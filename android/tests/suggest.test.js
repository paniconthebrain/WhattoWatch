const test = require("node:test"), assert = require("node:assert");
global.Picker = require("../../picker.js");
const Suggest = require("../app/src/main/assets/suggest.js");

const row = (type, title, genre, status = "Watched", note = "", year = "2000") => ({ type, title, genre, status, note, year, key: type + title });
const film = (title, genre, like = [], more = {}) => [title, more.names || 0, more.year || "2010", genre, more.rating ?? 8, "80% on Rotten Tomatoes", "About it", more.poster || "", more.page || title, like, more.after ?? -1];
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
const titles = (list) => list.map((c) => c.title);

test("movies: like what you watched, new to you, in the mood, and offline", async () => {
  setup([row("Movie", "Heat", "Crime / Thriller", "Watched", "", "1995"), row("Movie", "Departed", "Crime", "Not interested", "", "2010")], { Movie: [
    film("Heat", "Crime", [2], { year: "1986", page: "Heat (1986 film)" }), film("Wrong Heat", "Crime"), film("Heat", "Crime / Thriller", [4, 5], { year: "1995", page: "Heat (1995 film)" }),
    film("Airplane", "Comedy"), film("Sicario", "Action / Crime / Thriller", [], { page: "Sicario (2015 film)" }), film("The Départed", "Crime")] });
  const got = await drain("Movie", "thriller");
  assert.equal(got[0].title, "Sicario");
  assert.equal(got[0].why, "Heat");
  assert.equal(got[0].short, "Action / Crime");
  assert.deepEqual(got[0].source, ["Wikipedia", "https://en.wikipedia.org/wiki/Sicario_(2015_film)"]);
  assert.ok(!got.some((c) => /Airplane|Départed/.test(c.title)));
  assert.equal(got.end, "empty");
  assert.equal(calls.length, 0);
});
test("a crime show doesn't come up as an emotional drama", async () => {
  setup([row("Series", "Her", "Drama")], { Series: [film("Her", "Drama", [1, 2], { year: "2000", page: 1 }), film("Crimey", "Crime / Drama", [], { page: 2 }), film("Weepy", "Drama / Crime", [], { page: 3, poster: "1/2.jpg" })] });
  const got = await drain("Series", "drama");
  assert.deepEqual(titles(got), ["Weepy"]);
  assert.equal(got[0].poster, "https://static.tvmaze.com/uploads/images/original_untouched/1/2.jpg");
  assert.deepEqual(got[0].source, ["TVmaze", "https://www.tvmaze.com/shows/3"]);
});
test("cheered up doesn't mean a sad romance", async () => {
  setup([], { Movie: [film("Weep", "Romance / War / Drama"), film("Laugh", "Romance / Comedy / Drama"), film("Kiss", "Romance")] });
  assert.deepEqual(titles(await drain("Movie", "chill")).sort(), ["Kiss", "Laugh"]);
});
test("a sequel waits until you have seen the one before", async () => {
  const shelf = { Movie: [film("Alien", "Horror", [1, 2, 3], { year: "2000" }), film("Aliens", "Horror", [], { after: 0 }), film("Alien 3", "Horror", [], { after: 1 }), film("Hulk 2", "Horror", [], { after: -2 })] };
  setup([row("Movie", "Alien", "Horror")], shelf);
  assert.deepEqual(titles(await drain("Movie", "thriller")), ["Aliens"]);
  setup([row("Movie", "Alien", "Horror"), row("Movie", "Aliens", "Horror", "To watch", "", "2010")], shelf);
  assert.deepEqual(titles(await drain("Movie", "thriller")), []);
});
test("other names and other tabs count as yours", async () => {
  setup([row("Series", "Money Heist", "Crime", "Watched", "", "2017"), row("Anime", "Your Name", "Drama", "Watched", "", "2016"), row("Anime", "Dune", "Drama", "Watched", "", "1984")], {
    Series: [film("La casa de papel", "Crime", [1], { names: ["money heist"], year: "2017", page: 1 }), film("Lupin", "Crime", [], { page: 2 })],
    Movie: [film("Your Name", "Drama", [], { year: "2016" }), film("Dune", "Drama", [], { year: "2021" })] });
  const got = await drain("Series", "thriller");
  assert.deepEqual(got.map((c) => [c.title, c.why]), [["Lupin", "Money Heist"]]);
  assert.deepEqual(titles(await drain("Movie", "drama")), ["Dune"]);
});
test("anime: no later seasons of what you have, no sequels, no adult titles", async () => {
  setup([row("Anime", "Death Note", "Thriller / Mystery")], null);
  // AniList answers 404 with data when one of the searches finds nothing.
  serve({ status: 404, body: { errors: [1], data: { m0: { recommendations: { nodes: [like(1, "Monster", ["Drama", "Thriller"]), like(2, "Death Note Season 2", ["Thriller"]), like(3, "X", ["Thriller"], { isAdult: true }), like(4, "Part Two", ["Thriller"], { relations: { edges: [{ relationType: "PREQUEL", node: { type: "ANIME" } }] } }), { mediaRecommendation: null }] } }, Page: { media: [] } } } });
  const got = await drain("All", "thriller");
  assert.deepEqual(titles(got), ["Monster"]);
  assert.deepEqual([got[0].about, got[0].score, got[0].short], ["a b", "8.5 out of 10", "Thriller / Drama"]);
  assert.ok(calls.every((c) => c === "https://graphql.anilist.co"));
});
test("what counts as liked", () => {
  setup([row("Movie", "A", "Drama"), row("Movie", "B", "Drama", "Watched", "Didn't like it"), row("Movie", "C", "Drama", "Loved it"), row("Movie", "D", "Drama", "To watch"), row("Movie", "E", "Drama", "Rewatch"), row("Movie", "F", "Drama", "Rewatch", "Favourite")], null);
  assert.deepEqual(Suggest._.liked("Movie", "drama").map((x) => x.t.title + x.w), ["A1", "C6", "E2", "F6"]);
});
test("an empty list gets well rated titles, and All still works without a connection", async () => {
  setup([], { Movie: [film("Up", "Animation"), film("Meh", "Animation", [], { rating: 6.5 }), film("Unrated", "Animation", [], { rating: 0 })] });
  const got = await drain("All", "animation");
  assert.deepEqual(titles(got), ["Up"]);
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
  setup([row("Movie", "Heat", "Crime", "Watched", "", "1995"), row("Anime", "Naruto", "Action")], { Movie: [film("Heat", "Crime", [], { year: "1995" }), film("In the Heat of the Night", "Crime"), film("Heathers", "Comedy")], Series: [film("The Heat", "Crime", [], { page: 4 })] });
  assert.deepEqual(titles(Suggest.searchShelves("heat")), ["The Heat", "Heathers", "In the Heat of the Night"]);
  assert.deepEqual(Suggest.searchShelves("h"), []);
  serve({ body: { data: { Page: { media: [anime(1, "Naruto", ["Action"]), anime(2, "Naruto Shippuden", ["Action"], { averageScore: 60 })] } } } });
  assert.deepEqual(titles(await Suggest.searchAnime("naruto")), ["Naruto Shippuden"]);
});
