// Makes android/private/catalogue.json: well-known movies and series, what they are about, and which are alike.
// Run it before a build to refresh the app's titles:  node tools/catalogue.js
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "../android/private/catalogue.json"), ALIKE = 14;

// ---- Genres, in the words the app's feelings look for
const WORDS = {
  Crime: /crime|criminal|gangster|mafia|\bmob\b|heist|caper|\bnoir\b|police|detective/, Thriller: /thriller|suspense/, Mystery: /mystery|whodunn?it/,
  Horror: /horror|slasher|zombie|vampire|splatter/, Spy: /\bspy\b|espionage/, Comedy: /comed|sitcom|satir|parod|spoof|farce|mockumentary|slapstick/, Romance: /romantic|romance|love story/,
  Action: /\baction\b|martial arts|swashbuckler|wuxia|kung fu/, Superhero: /superhero/, "Sci-Fi": /science[- ]fiction|sci-?fi|dystopian|cyberpunk|apocalyptic|space opera|kaiju/,
  Adventure: /adventure/, Fantasy: /fantasy|supernatural(?![- ](\w+[- ]){0,2}(horror|thriller|slasher))|fairy tale|magic(al)? realis/, Drama: /drama|tragedy|coming-of-age(?!.*comed)|soap opera|telenovela|legal|medical/, War: /\b(anti-)?war\b|military/,
  Animation: /animat|stop-motion|\banime\b/, Biography: /biograph|biopic/, History: /histor|period drama/, Western: /\bwesterns?\b/, Musical: /musical/, Sports: /\bsports?\b|boxing/,
  Family: /family|child/, Documentary: /documentar|docuseries/,
};
const DARK = /^(Crime|Thriller|Horror)$/;
// In the order the text names them: "a crime drama" is Crime first.
function genresIn(text) {
  const t = text.toLowerCase().replace(/live[- ]action/g, "");
  return Object.entries(WORDS).map(([g, re]) => [g, t.search(re)]).filter((x) => x[1] >= 0).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
}
// "Heat is a 1995 American epic crime film": the part that says what it is.
const what = (intro) => intro.match(/\b(?:is|was|are) (?:an?|the)\b(.{0,220}?\b(?:films?|movies?|series|sitcom|serial|program(?:me)?|show|documentary|K-drama|telenovela|soap opera))\b/i)?.[1] || "";
function genresOf(lead, evidence, most = 3) {
  const out = genresIn(lead), count = {};
  for (const e of evidence) for (const g of genresIn(e)) count[g] = (count[g] || 0) + 1;
  for (const [g, n] of Object.entries(count).sort((a, b) => b[1] - a[1])) if (out.length < most && n > 1 && !out.includes(g)) out.push(g);
  if (!out.length) out.push(...Object.keys(count).slice(0, 2));
  // When the article doesn't say what comes first, the darker side does.
  const vague = !genresIn(lead).length;
  // A black comedy about a crime is no feel-good comedy.
  const black = /(black|dark|macabre) (romantic )?comed/i.test(lead + evidence.join());
  // A "crime comedy" is a comedy, a "comedy horror" is not.
  if (!black && /(crime|criminal|gangster|police|detective|heist|caper|mystery|horror|thriller|spy)[- ](\w+[- ])?(comedy|sitcom)/i.test(lead)) out.sort((a, b) => (b === "Comedy") - (a === "Comedy"));
  if (vague || black) out.sort((a, b) => DARK.test(b) - DARK.test(a));
  if (black && out.includes("Drama")) out.sort((a, b) => (a === "Comedy") - (b === "Comedy"));
  return out.slice(0, 4);
}

// ---- Texts
const LATIN = /^[\p{Script=Latin}\P{L}]+$/u;
const bare = (page) => page.replace(/ \([^()]*\)$/, "");
const plain = (s) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^the /, "");
function sentences(text, title = "") {
  const out = [];
  // "Mamma Mia! is a film": a title with ! or ? or . in it doesn't end the sentence.
  if (/[!?.]/.test(title)) text = text.split(title).join(title.replace(/[!?.]/g, (c) => ({ "!": "\ue001", "?": "\ue002", ".": "\ue003" })[c]));
  for (const line of text.split("\n")) for (const { segment } of new Intl.Segmenter("en", { granularity: "sentence" }).segment(line)) {
    const last = out.at(-1);
    // "Dr. Strangelove" and "J. K. Rowling" are not the end of a sentence.
    if (last && /(\b(Dr|Mr|Mrs|Ms|St|Jr|Sr|vs|Lt|Sgt|Capt|Col|Gen|Prof|No|Vol|feat|transl|lit)|\b\p{Lu})\.\s*$/u.test(last)) out[out.length - 1] = last + segment;
    else out.push(segment);
  }
  return out.map((s) => s.trim().replace(/[\ue001-\ue003]/g, (c) => "!?."[c.charCodeAt(0) - 0xe001])).filter(Boolean);
}
function short(text, max = 330) {
  let out = "";
  for (const s of sentences(text)) { if (out && (out + " " + s).length > max) break; out += (out ? " " : "") + s; if (out.length > max * 0.6) break; }
  return out.length <= max + 60 ? out : out.slice(0, max).replace(/\s+\S*$/, "") + "…";
}
// "(played by Al Pacino)" and bare names in brackets after a character get in the way.
const clean = (s) => s.replace(/\s\((?:played by |voiced by |portrayed by )?(?:\p{Lu}[\p{L}'’.-]*\s?){1,4}\)/gu, "");
const TELLS = /\b(follows|tells|chronicles|depicts|recounts|explores|portrays|(cent(er|re)|revolve|focus)(s|es|ed)? (on|around|upon)|is about|set (in|on|during|against|mostly|mainly|primarily|partly)|the (story|plot) (of|is|concerns))\b/gi;
const WHO = /\b(as|plays?|portrays?|about) (an?|the|two|three|four|[\p{Lu}][^,.]{2,40}, (an?|the))\b|\b(who|whose|must|tries|discovers?|in which)\b/giu;
const BUSINESS = /\b(premier|releas|gross|box[- ]office|award|nominat|critics|critically|critical|acclaim|budget|filming|photograph|festival|review|soundtrack|distribut|best-?selling|sequel|prequel|remake|installment|instalment|franchise|trilogy|rating|million|highest|adapted|filmed|shot (in|on)|cinematograph|composed|music (by|was|is)|originally|script|screenplay|produced|developed (by|for)|based on|signed|joined|themes?|development|concept|collaboration|supporting|studios?|rights|homage|source material|titular role|(title|lead|main) (role|character)|co-?star)\w*\b/gi;
// The introduction of an article mixes the story with awards and box office. Take the story,
// or else how the plot begins: only the beginning, so nothing is given away.
function story(intro, plot = "", title = "") {
  const list = sentences(intro.slice(0, 2200), title), first = list[0] || "";
  const count = (s, re) => s.match(re)?.length || 0;
  // A list of actors is no story.
  const crowd = (s) => { const w = s.match(/\p{L}[\p{L}'’.-]*/gu) || []; return w.filter((x) => /^\p{Lu}/u.test(x)).length > w.length * 0.42; };
  const worth = (s) => (crowd(s) ? -2 : 0) + Math.min(3, count(s, TELLS) * 2 + count(s, WHO)) - count(s, BUSINESS) * 1.5 - (s.length > 420 ? 2 : 0) - (/^(he|she|his|her|they|their|however|meanwhile|police|there|although)\b/i.test(s) ? 1.5 : 0) - (/\b(later|eventually|finally|in the end|ultimately)\b/i.test(s) ? 1 : 0);
  let best = -1, top = 1.4;
  for (let i = 1; i < Math.min(list.length, 9); i++) if (worth(list[i]) > top) { top = worth(list[i]); best = i; }
  if (best < 0) return plot.length > 60 ? short(clean(plot), 240) : short(first);
  let out = list[best];
  if (list[best + 1] && !list[best + 1].match(BUSINESS) && !crowd(list[best + 1]) && (out + list[best + 1]).length < 330) out += " " + list[best + 1];
  return short(clean(out));
}
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s*--+\s*/g, " – ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&rsquo;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").replace(/ ([.,;:!?])/g, "$1").trim();

// ---- Scores
function score(list) {
  const of = (by, how, re) => list.filter((s) => s[1] === by && (!how || !s[2] || s[2] === how)).map((s) => s[0].match(re)?.[1]).find(Boolean);
  const tomatoes = of("Q105584", "Q108403393", /^(\d+)\s*%$/), average = of("Q105584", "Q108403540", /^([\d.]+)\s*\/\s*10$/), critic = of("Q150248", "", /^(\d+)\s*\/\s*100$/);
  const known = [average && +average, critic && critic / 10].filter(Boolean);
  const rating = known.length ? known.reduce((a, b) => a + b) / known.length : tomatoes ? 4.5 + tomatoes / 28 : 0;
  return [Math.round(rating * 10) / 10, tomatoes ? `${tomatoes}% on Rotten Tomatoes` : critic ? `${critic} out of 100 on Metacritic` : ""];
}

// ---- What is alike
const NATION = /\b(American|British|English|Scottish|Irish|Welsh|Canadian|Australian|New Zealand|French|German|West German|East German|Italian|Spanish|Portuguese|Brazilian|Mexican|Argentine|Chilean|Colombian|Japanese|South Korean|Korean|Chinese|Hong Kong|Taiwanese|Indian|Pakistani|Bangladeshi|Nepalese|Thai|Turkish|Russian|Soviet|Ukrainian|Polish|Czech|Czechoslovak|Hungarian|Romanian|Greek|Swedish|Norwegian|Danish|Finnish|Icelandic|Dutch|Belgian|Swiss|Austrian|Israeli|Iranian|Egyptian|South African|[A-Z]\w+(-language|-speaking))\b/g;
const NOISE = /winner|winning|nominee|directed by|scored by|composed by|produced by|cinematography|edited by|shot (in|on|at|entirely)|filmed in|IMAX|3D|4DX|D-Box|re-?release|directorial debut|debut films|color films|black-and-white|stubs|screenplays? by|written by|television films$|original programming|\bshows? filmed|network|produced|(Entertainment|Pictures|Studios?|Productions?|Enterprises|Company|Media|Bros\.?|Artists|Zoetrope|Miramax|Netflix|HBO|Amazon|Hulu|Lionsgate|A24|Apple TV\+?|Television|Channel) .*(films|series|shows?)$|registry|preserved|banned|censored|controvers|Upcoming|debuts$|endings$|series by |television series based|multi-?camera|single-camera|split-screen|nonlinear|Dolby|70 ?mm|CinemaScope|lost films/i;
// "1990s American heist films" and "English-language heist films" both mean heist.
function topics(categories) {
  const out = new Map();
  for (const c of categories) {
    if (NOISE.test(c)) continue;
    const t = c.replace(/^(\d{4}s?|\d+th-century)\s+/, "").replace(NATION, "").replace(/\b(television|TV)\b/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    if (/^(films?|series|shows?|movies|series set in|films set in( the)? \d.*|.*\d{4}s?)$/.test(t) || t.length < 6) continue;
    const place = /set (in|on|at) /i.test(c) && /set (in|on|at) (the )?\p{Lu}/u.test(c);
    out.set("c:" + t.replace(/ (films?|series|shows?|movies)$/, ""), place ? 0.35 : /created by/.test(t) ? 0.8 : /\babout\b/.test(t) ? 1.25 : /based on/.test(t) ? 0.4 : 1);
  }
  return out;
}
const COMMON = new Set("about above after again against along also although among another around away back because become becomes before begins behind being between both bring brings cannot come comes could does doing done down during each eventually ever every find finds first from gets give gives goes going have having help here himself herself however into itself just keep later learns leave leaves left like made make makes making more most much must near never next night once only other others over part place back reveals revealed same says second seen several shows since some soon still such take takes tells than that their them themselves then there these they thing this those though three through time together told toward tries trying turn turns under unable until upon used using very wants well were what when where which while whom whose will with within without work would year years your days begin agrees asks attempts called calls decides film films movie series season episode episodes show character characters story plot named return returns arrives meanwhile".split(" "));
// Words that start with a capital are mostly names of characters, so only the others count.
function words(s) {
  const out = new Map();
  for (const w of s.match(/(?<![\p{L}'’-])\p{Ll}[\p{L}]{3,}/gu) || []) { const k = w.replace(/(ies)$/, "y").replace(/(?<=[^s])s$/, ""); if (!COMMON.has(w) && !COMMON.has(k)) out.set("w:" + k, (out.get("w:" + k) || 0) + 1); }
  for (const [k, n] of out) out.set(k, 1 + Math.log(n));
  return out;
}
// Actors: the names in the sentence that lists the cast.
function cast(intro) {
  const s = sentences(intro.slice(0, 1500)).filter((x) => /\b(star|starring|cast|voices?|features?|featuring|played by)\b/i.test(x)).join(" ").replace(/^.*?\b(stars?|starring|cast|voices?|features?|featuring|played by)\b/i, "");
  return (s.match(/\p{Lu}[\p{L}'’.-]+(?: (?:de|van|von|der|la|da|di|del|bin|al))*(?: \p{Lu}[\p{L}'’.-]+)+/gu) || []).slice(0, 14).map((n) => "a:" + plain(n));
}
// For every title, how much it shares with each other one: 0 to 1. What too many titles have says nothing.
function compare(list, part, most) {
  const df = new Map(), n = list.length, top = Math.max(10, n * most);
  for (const t of list) for (const k of t[part].keys()) df.set(k, (df.get(k) || 0) + 1);
  const at = new Map(), vectors = list.map((t, i) => {
    const v = [...t[part]].filter(([k]) => df.get(k) > 1 && df.get(k) <= top).map(([k, w]) => [k, w * Math.log(1 + n / df.get(k))]);
    const size = Math.sqrt(v.reduce((s, x) => s + x[1] ** 2, 0)) || 1;
    for (const x of v) { x[1] /= size; if (!at.has(x[0])) at.set(x[0], { who: new Int32Array(df.get(x[0])), w: new Float32Array(df.get(x[0])), n: 0 }); const p = at.get(x[0]); p.who[p.n] = i; p.w[p.n++] = x[1]; }
    return v;
  });
  const out = new Float32Array(n);
  return (i) => { out.fill(0); for (const [k, w] of vectors[i]) { const { who, w: u, n: m } = at.get(k); for (let j = 0; j < m; j++) out[who[j]] += w * u[j]; } out[i] = 0; return out; };
}
// The first genre says most about a title.
function sameFeel(a, b) {
  const at = (list, g) => { const i = list.indexOf(g); return i < 0 ? 0 : 1 - i * 0.2; }, size = (list) => Math.sqrt(list.reduce((s, _, i) => s + (1 - i * 0.2) ** 2, 0));
  const near = a.reduce((s, g) => s + at(a, g) * at(b, g), 0) / (size(a) * size(b));
  const funny = (x, y) => x[0] === "Comedy" && !y.includes("Comedy"), drawn = a.includes("Animation") !== b.includes("Animation");
  return near * (funny(a, b) || funny(b, a) ? 0.5 : 1) * (drawn ? 0.7 : 1);
}
function alike(list) {
  const topic = compare(list, "topics", 0.25), word = compare(list, "words", 0.05), person = compare(list, "people", 1);
  return list.map((t, i) => {
    const a = topic(i), b = word(i), c = person(i), all = [];
    for (let j = 0; j < list.length; j++) {
      const u = list[j], near = 0.5 * a[j] + 0.35 * b[j] + 0.15 * c[j];
      if (near < 0.03 || (u.rating && u.rating < 5.8)) continue;
      const era = 0.6 + 0.4 * Math.exp(-Math.abs(t.year - u.year) / 20), good = Math.min(1, Math.max(0, ((u.rating || 6.5) - 5.5) / 3));
      all.push([j, (near + 0.02) * (0.3 + 0.7 * sameFeel(t.genre, u.genre)) * era * (0.45 + 0.35 * u.known + 0.2 * good)]);
    }
    all.sort((x, y) => y[1] - x[1]);
    // Not only the rest of the same saga.
    let saga = 0;
    return all.filter(([j]) => !list[j].saga.some((s) => t.saga.includes(s)) || ++saga <= 3).slice(0, ALIKE).map((x) => x[0]);
  });
}
// The movie a sequel follows. Wikidata often knows, else the article says "a sequel to ...", else it is
// the last one before it in the same series or with the same name. -2: it follows something, but what?
function before(movies) {
  const place = new Map(movies.map((t, i) => [t.id, i])), called = new Map(), members = new Map();
  const base = (t) => plain(t.title.replace(/(: | [–-] | (Part|Vol\.?|Volume|Chapter|Episode)\b| (\d|II|III|IV|V|VI|VII|VIII|IX|X)+$).*$/, ""));
  movies.forEach((t, i) => { for (const [map, keys] of [[called, [base(t)]], [members, t.saga]]) for (const k of keys) map.set(k, [...(map.get(k) || []), i]); });
  const last = (t, list) => (list || []).filter((i) => +movies[i].year < +t.year).sort((x, y) => movies[y].year - movies[x].year)[0];
  return movies.map((t) => {
    if (!t.sequel) return -1;
    const known = t.after?.map((x) => place.get(x)).find((x) => x >= 0 && +movies[x].year <= +t.year);
    if (known >= 0) return known;
    const said = t.intro.match(/\b(?:sequel|follow-up|successor) (?:to|of) (.{4,160})/)?.[1];
    const named = said && movies.map((m, i) => [i, said.indexOf(m.title), m.title.length]).filter(([i, at]) => at >= 0 && at < 60 && movies[i] !== t && +movies[i].year < +t.year).sort((x, y) => x[1] - y[1] || y[2] - x[2])[0];
    if (named) return named[0];
    const saga = t.saga.map((s) => members.get(s)).filter((m) => m.length < 16).sort((x, y) => x.length - y.length).map((m) => last(t, m)).find((x) => x >= 0);
    const same = saga ?? last(t, called.get(base(t)));
    if (same >= 0) return same;
    return /\d|\b(II|III|IV|V|Part|Vol)\b|: /.test(t.title) && called.get(base(t)).length < 2 ? -2 : -1;
  });
}

// ---- Putting it together
const ADULT = /pornograph|softcore|sexploitation|hentai|propaganda/i;
// Films made for followers of an anime series: "Pokémon: The First Movie".
const spinOff = (page, categories) => /\bmovie\b|Advent Children/i.test(page) && categories.some((c) => /\banime\b/i.test(c));
// "Seven (stylized as Se7en)"
const known = (intro) => [...(sentences(intro)[0] || "").matchAll(/\b(?:stylized|stylised|known|marketed|released|titled)\b[^;,()]*? as ([^;,()]+)/g)].map((m) => m[1].trim());
function names(title, others) {
  const seen = new Set([plain(title)]);
  return others.filter((o) => o && LATIN.test(o) && o.length < 60).filter((o) => { const p = plain(o); return p.length > 1 && !seen.has(p) && seen.add(p); }).slice(0, 7).map(plain);
}
function describe(o, a = {}, w = { intro: "", plot: "", categories: [] }, genres = {}) {
  const lead = what(sentences(w.intro, a.page && bare(a.page))[0] || ""), topic = topics(w.categories), kinds = (a.genre || []).map((g) => genres[g] || "").filter(Boolean);
  for (const g of a.genre || []) topic.set("g:" + g, 0.6);
  for (const s of a.subject || []) topic.set("s:" + s, 0.9);
  for (const s of a.from || []) topic.set("f:" + s, 0.5);
  if (!a.language?.includes("Q1860")) for (const l of a.language || []) topic.set("l:" + l, 0.7);
  for (const g of o.genres || []) topic.set("t:" + g, 0.8);
  topic.set("y:" + String(o.year || a.year).slice(0, 3), 0.4);
  const people = new Map([...(a.writer || []).map((p) => ["p:" + p, 0.6]), ...cast(w.intro).map((p) => [p, 0.7]), ...[...(a.director || []), ...(a.creator || [])].map((p) => ["p:" + p, 1.2])]);
  return { lead, kinds, topics: topic, people, words: words(w.plot + " " + w.intro + " " + (o.summary || "")), saga: a.series || [], intro: w.intro, sequel: w.categories.some((c) => /\bsequel films$/.test(c)) };
}
// Streaming series. South Asian television also has hundreds of daily soaps, which stay out.
const STREAMED = /Netflix|Prime Video|Hotstar|Sony ?LIV|ZEE5|Voot|ALTBalaji|MX Player|Viral Fever|JioCinema|Hoichoi|web series/i;
function build({ film, show, near = [], ids, about, genres, wiki }) {
  const seen = new Set();
  function fromArticle(id, only) {
    const a = about[id], w = a && wiki[a.page];
    if (!w?.intro || seen.has(a.page) || w.categories.some((c) => ADULT.test(c)) || spinOff(a.page, w.categories) || (only && !w.categories.some((c) => only.test(c)))) return null;
    seen.add(a.page);
    const d = describe({}, a, w, genres), title = bare(a.page), year = d.lead.match(/\b(19|20)\d\d\b/)?.[0] || a.year || w.intro.match(/\b(?:premier|releas|air)\w* .{0,60}?\b((?:19|20)\d\d)\b/)?.[1];
    const genre = genresOf(d.lead, [...w.categories.filter((c) => / (films|series)$/.test(c) && !/^(Films|Television|Web) /.test(c)), ...d.kinds]);
    if (d.kinds.some((k) => ADULT.test(k)) || !(year >= 1925) || !genre.length) return null;
    const [rating, said] = score(a.scores);
    return { ...d, id, title, other: names(title, [...known(w.intro), a.name, a.original, ...a.other]), year, genre, rating, said, about: story(w.intro, w.plot, title), poster: "", page: a.page, after: a.after };
  }
  const movies = film.map((f) => fromArticle(f.id)).filter(Boolean);
  const series = [], taken = new Set();
  for (const s of show) {
    const id = ids[s.imdb], a = about[id], w = a && wiki[a.page], d = describe({ ...s, summary: text(s.summary) }, a, w, genres);
    if (taken.has(s.maze) || ADULT.test(s.genres.join()) || (w && w.categories.some((c) => ADULT.test(c)))) continue;
    taken.add(s.maze);
    if (a) seen.add(a.page);
    const own = s.genres.map((g) => ({ "Science-Fiction": "Sci-Fi", Espionage: "Spy", Children: "Family", Legal: "Drama", Medical: "Drama", Supernatural: "Fantasy", Music: "Musical" })[g] || g).filter((g) => WORDS[g]);
    const kind = s.kind === "Scripted" ? "" : s.kind, said = genresOf(d.lead, [], 0);
    // TVmaze starts with "Drama" whatever the show is, so what else it says comes first. Its "Family" is often about one, not for one.
    const more = own.filter((g) => g !== "Drama" && !(g === "Family" && own.includes("Drama") && !own.includes("Comedy")));
    const genre = [...new Set([...(kind ? [kind] : []), ...said, ...more, ...own])].filter((g) => g !== "Family" || more.includes(g)).slice(0, 4);
    if (!genre.length) continue;
    const title = [a && !/list of|franchise/i.test(a.page) && bare(a.page), s.title, a?.name, ...(a?.other || [])].find((t) => t && LATIN.test(t));
    if (!title) continue;
    series.push({ ...d, id, title, other: names(title, [s.title, ...known(w?.intro || ""), a?.name, a?.original, ...(a?.other || [])]), year: s.year, genre, rating: s.rating, said: s.rating ? `${s.rating.toFixed(1)} out of 10` : "", about: short(text(s.summary)), poster: s.poster.split("/original_untouched/")[1] || "", page: s.maze, sequel: false });
  }
  series.push(...near.map((x) => fromArticle(x.id, STREAMED)).filter(Boolean).map((t) => ({ ...t, sequel: false })));
  // "The Penthouse: War in Life" is also just "The Penthouse", unless something else is.
  const head = (t) => { const h = t.title.split(/: | [–-] /)[0]; return h !== t.title && plain(h).length > 3 ? plain(h) : ""; }, times = new Map();
  for (const t of series) for (const n of new Set([plain(t.title), ...t.other, head(t)])) times.set(n, (times.get(n) || 0) + 1);
  for (const t of series) if (head(t) && times.get(head(t)) === 1) t.other.push(head(t));
  for (const list of [movies, series]) list.forEach((t, i) => (t.known = 1 / (1 + i / (list.length / 6))));
  const first = before(movies);
  const rows = (list) => { const like = alike(list); return list.map((t, i) => [t.title, t.other.length ? t.other : 0, t.year, t.genre.join(" / "), t.rating, t.said, t.about, t.poster, t.page, like[i], list === movies ? first[i] : -1]); };
  return { made: new Date().toISOString().slice(0, 10), Movie: rows(movies), Series: rows(series) };
}

if (require.main === module) require("./collect.js").collect().then((raw) => {
  const c = build(raw);
  if (c.Movie.length < 3000 || c.Series.length < 1500) throw new Error(`Too few titles: ${c.Movie.length} movies, ${c.Series.length} series`);
  fs.writeFileSync(OUT, JSON.stringify(c));
  console.log(`${c.Movie.length} movies, ${c.Series.length} series, ${Math.round(fs.statSync(OUT).size / 1024)} KB`);
}).catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { build, genresIn, genresOf, what, story, short, score, topics };
