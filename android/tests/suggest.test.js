const test = require("node:test"), assert = require("node:assert");
global.Picker = require("../../picker.js");
const Suggest = require("../app/src/main/assets/suggest.js");

const row = (type, title, genre, status = "Watched", note = "", year = "2000") => ({ type, title, genre, status, note, year, key: type + title });
const film = (id, title, genres, like = [], more = {}) => [id, title, more.original || "", more.year || "2010", genres, more.rating || 8, "About it", "/p.jpg", like];
const anime = (id, english, genres, more) => ({ id, title: { english, romaji: english }, synonyms: [], format: "TV", countryOfOrigin: "JP", startDate: { year: 2012 }, genres, averageScore: 85, popularity: 90000, description: "a<br>b", coverImage: { extraLarge: "https://s4.anilist.co/x.jpg" }, isAdult: false, ...more });
const like = (...a) => ({ mediaRecommendation: anime(...a) });
let calls;
function serve(answer) {
  calls = [];
  global.fetch = async (url) => {
    calls.push(String(url));
    if (answer instanceof Error) throw answer;
    return { ok: (answer.status || 200) < 400, status: answer.status || 200, json: async () => answer.body };
  };
}
function setup(library, catalogue) { Suggest.setup({ library, shown: [] }); Suggest.stock(catalogue); Suggest.learn(); serve(new TypeError("offline")); }
const drain = async (type, mood, n = 20) => { const out = []; try { for (let i = 0; i < n; i++) out.push(await Suggest.next(type, mood)); } catch (e) { out.end = e.code; } return out; };

test("movies: like what you watched, new to you, in the mood, and offline", async () => {
  setup([row("Movie", "Heat", "Crime / Thriller", "Watched", "", "1995"), row("Movie", "Departed", "Crime", "Not interested", "", "2010")], { Movie: [
    film(1, "Heat", [80], [2], { year: "1986" }), film(2, "Wrong Heat", [80]), film(3, "Heat", [80, 53], [4, 5], { year: "1995" }),
    film(4, "Airplane", [35]), film(5, "Sicario", [28, 18, 80, 53]), film(6, "The Départed", [80])] });
  const got = await drain("Movie", "thriller");
  assert.equal(got[0].title, "Sicario");
  assert.equal(got[0].why, "Heat");
  assert.equal(got[0].short, "Crime / Thriller");
  assert.equal(got[0].poster, "https://image.tmdb.org/t/p/w500/p.jpg");
  assert.ok(!got.some((c) => /Airplane|Départed/.test(c.title)));
  assert.equal(got.end, "empty");
  assert.equal(calls.length, 0);
});
test("a crime show doesn't come up as an emotional drama", async () => {
  setup([row("Series", "Her", "Drama")], { Series: [film(1, "Her", [18], [1, 2], { year: "2000" }), film(2, "Crimey", [18, 80]), film(3, "Weepy", [18])] });
  assert.deepEqual((await drain("Series", "drama")).map((c) => c.title), ["Weepy"]);
});
test("anime: no later seasons of what you have, no sequels, no adult titles", async () => {
  setup([row("Anime", "Death Note", "Thriller / Mystery")], null);
  // AniList answers 404 with data when one of the searches finds nothing.
  serve({ status: 404, body: { errors: [1], data: { m0: { recommendations: { nodes: [like(1, "Monster", ["Thriller"]), like(2, "Death Note Season 2", ["Thriller"]), like(3, "X", ["Thriller"], { isAdult: true }), like(4, "Part Two", ["Thriller"], { relations: { edges: [{ relationType: "PREQUEL", node: { type: "ANIME" } }] } }), { mediaRecommendation: null }] } }, Page: { media: [] } } } });
  const got = await drain("All", "thriller");
  assert.deepEqual(got.map((c) => c.title), ["Monster"]);
  assert.equal(got[0].about, "a b");
  assert.ok(calls.every((c) => c === "https://graphql.anilist.co"));
});
test("what counts as liked", () => {
  setup([row("Movie", "A", "Drama"), row("Movie", "B", "Drama", "Watched", "Didn't like it"), row("Movie", "C", "Drama", "Loved it"), row("Movie", "D", "Drama", "To watch"), row("Movie", "E", "Drama", "Rewatch"), row("Movie", "F", "Drama", "Rewatch", "Favourite")], null);
  assert.deepEqual(Suggest._.liked("Movie", "drama").map((x) => x.t.title + x.w), ["A1", "C6", "E2", "F6"]);
});
test("an empty list gets well rated titles, and All still works without a connection", async () => {
  setup([], { Movie: [film(1, "Up", [16]), film(2, "Meh", [16], [], { rating: 6.5 })] });
  const got = await drain("All", "animation");
  assert.deepEqual(got.map((c) => c.title), ["Up"]);
  assert.equal(got[0].why, "");
  assert.equal(got.end, "offline");
});
test("problems are told apart", async () => {
  const code = async (answer) => { setup([], null); serve(answer); return Suggest.next("Anime", "any").then(() => "none", (e) => e.code); };
  assert.equal(await code(new TypeError("x")), "offline");
  assert.equal(await code({ status: 429, body: {} }), "busy");
  assert.equal(await code({ status: 500, body: null }), "service");
  assert.deepEqual(Suggest.types("All"), ["Anime"]);
});
test("finding a title to add", async () => {
  setup([row("Movie", "Heat", "Crime", "Watched", "", "1995"), row("Anime", "Naruto", "Action")], { Movie: [film(1, "Heat", [80], [], { year: "1995" }), film(2, "In the Heat of the Night", [80]), film(3, "Heathers", [35])], Series: [film(4, "The Heat", [80])] });
  assert.deepEqual(Suggest.searchShelves("heat").map((c) => c.title), ["The Heat", "Heathers", "In the Heat of the Night"]);
  assert.deepEqual(Suggest.searchShelves("h"), []);
  serve({ body: { data: { Page: { media: [anime(1, "Naruto", ["Action"]), anime(2, "Naruto Shippuden", ["Action"], { averageScore: 60 })] } } } });
  assert.deepEqual((await Suggest.searchAnime("naruto")).map((c) => c.title), ["Naruto Shippuden"]);
});
