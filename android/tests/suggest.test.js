const test = require("node:test"), assert = require("node:assert");
global.Picker = require("../../picker.js");
const Suggest = require("../app/src/main/assets/suggest.js");

const row = (type, title, genre, status = "Watched", note = "", year = "2000") => ({ type, title, genre, status, note, year, key: type + title });
const movie = (id, title, genre_ids, more) => ({ id, title, genre_ids, vote_count: 900, vote_average: 8, release_date: "2010-01-01", overview: "o", poster_path: "/p.jpg", ...more });
const anime = (id, english, genres, more) => ({ mediaRecommendation: { id, title: { english, romaji: english }, synonyms: [], format: "TV", countryOfOrigin: "JP", startDate: { year: 2012 }, genres, averageScore: 85, popularity: 90000, description: "a<br>b", coverImage: { extraLarge: "https://s4.anilist.co/x.jpg" }, isAdult: false, ...more } });
let calls;
function serve(handler) {
  calls = [];
  global.fetch = async (url, o = {}) => {
    calls.push({ url: String(url), ...o });
    const r = handler(new URL(url), o);
    if (r instanceof Error) throw r;
    return { ok: (r.status || 200) < 400, status: r.status || 200, json: async () => r.body };
  };
}
const drain = async (type, mood, n = 20) => { const out = []; try { for (let i = 0; i < n; i++) out.push(await Suggest.next(type, mood)); } catch (e) { out.end = e.code; } return out; };

test("movies: like what you watched, new to you, in the mood, well rated", async () => {
  serve((u) => u.pathname.includes("/search/") ? { body: { results: [{ id: 9, title: "Heat", release_date: "1986-01-01" }, { id: 7, title: "Heat", release_date: "1995-12-15" }] } }
    : u.pathname.endsWith("/7/recommendations") ? { body: { results: [movie(1, "Sicario", [28, 18, 80, 53]), movie(2, "The Départed", [80]), movie(3, "Airplane", [35]), movie(4, "Bad", [80], { vote_average: 4 }), movie(5, "Obscure", [80], { vote_count: 3 })] } }
    : { body: { results: [] } });
  Suggest.setup({ key: "k".repeat(32), shown: [], library: [row("Movie", "Heat", "Crime / Thriller", "Watched", "", "1995"), row("Movie", "Departed", "Crime", "Not interested")] });
  const got = await drain("Movie", "thriller");
  assert.deepEqual(got.map((c) => c.title), ["Sicario"]);
  assert.equal(got.end, "empty");
  assert.equal(got[0].short, "Crime / Thriller");
  assert.equal(got[0].why, "Heat");
  assert.ok(calls.every((c) => c.url.includes("api_key=")));
});
test("a crime show doesn't come up as an emotional drama", async () => {
  serve((u) => u.pathname.includes("/search/") ? { body: { results: [{ id: 7, title: "Her", release_date: "2000-01-01" }] } }
    : { body: { results: [movie(1, "Crimey", [18, 80]), movie(2, "Weepy", [18])] } });
  Suggest.setup({ key: "k".repeat(32), shown: [], library: [row("Movie", "Her", "Drama")] });
  assert.deepEqual((await drain("Movie", "drama")).map((c) => c.title), ["Weepy"]);
});
test("anime: no key needed, no later seasons of what you have, no adult titles", async () => {
  serve(() => ({ status: 404, body: { errors: [1], data: { m0: { recommendations: { nodes: [anime(1, "Monster", ["Thriller"]), anime(2, "Death Note Season 2", ["Thriller"]), anime(3, "X", ["Thriller"], { isAdult: true }), anime(4, "Part Two", ["Thriller"], { relations: { edges: [{ relationType: "PREQUEL", node: { type: "ANIME" } }] } }), { mediaRecommendation: null }] } }, Page: { media: [] } } } }));
  Suggest.setup({ key: "", shown: [], library: [row("Anime", "Death Note", "Thriller / Mystery")] });
  const got = await drain("All", "thriller");
  assert.deepEqual(got.map((c) => c.title), ["Monster"]);
  assert.equal(got[0].about, "a b");
  assert.ok(calls.every((c) => c.url === "https://graphql.anilist.co"));
});
test("what counts as liked", () => {
  Suggest.setup({ library: [row("Movie", "A", "Drama"), row("Movie", "B", "Drama", "Watched", "Didn't like it"), row("Movie", "C", "Drama", "Watched", "Favorite, might rewatch later"), row("Movie", "D", "Drama", "Not watched"), row("Movie", "E", "Drama", "Rewatch")] });
  assert.deepEqual(Suggest._.liked("Movie", "drama").map((x) => x.t.title + x.w), ["A1", "C6", "E2"]);
});
test("with nothing watched it browses popular titles", async () => {
  serve((u) => ({ body: { results: u.pathname.endsWith("/discover/movie") ? [movie(1, "Up", [16])] : [] } }));
  Suggest.setup({ key: "k".repeat(32), shown: [], library: [] });
  assert.equal((await Suggest.next("Movie", "animation")).why, "");
});
test("problems are told apart", async () => {
  const code = async (type, r) => { serve(() => r); Suggest.setup({ library: [] }); return Suggest.next(type, "any").then(() => "none", (e) => e.code); };
  Suggest.setup({ key: "k".repeat(32), shown: [] });
  assert.equal(await code("Movie", new TypeError("x")), "offline");
  assert.equal(await code("Movie", { status: 401, body: {} }), "key");
  assert.equal(await code("Anime", { status: 429, body: {} }), "busy");
  assert.equal(await code("Anime", { status: 500, body: null }), "service");
  Suggest.setup({ key: "" });
  assert.equal(await code("Movie", {}), "nokey");
  assert.deepEqual(Suggest.types("All"), ["Anime"]);
});
test("a long TMDB token goes in a header, not the address", async () => {
  serve(() => ({ body: {} }));
  Suggest.setup({ key: "e".repeat(200) });
  await Suggest.checkKey();
  assert.ok(!calls[0].url.includes("eee"));
  assert.match(calls[0].headers.Authorization, /^Bearer e+$/);
});
