const test = require("node:test"), assert = require("node:assert");
const { parse, pool, pick } = require("./picker.js");

const sheet = [
  ["SN", "Title", "Year", "Genre", "Status", "Notes"],
  ["1", "Not", "2001", "Crime / Drama", "Not watched", "a note"],
  ["2", "To", "2002", "Drama / Crime", "To watch"],
  ["3", "Re", "2003", "Comedy", "rewatch "],
  ["4", "Ing", "2004", "Sci-Fi / Thriller", "Watching"],
  ["5", "Done", "2005", "Drama", "Watched"],
  ["6", "No", "2006", "Drama", "Not interested"],
  ["7", "Blank", "2007", "Drama"],
  [],
];
const names = (l) => l.map((t) => t.title).join();
const all = parse(sheet, "Movie");

test("only the four wanted statuses are kept", () => {
  assert.equal(names(all), "Not,To,Re,Ing");
  assert.equal(all[0].note, "a note");
  assert.equal(all[1].note, "");
});
test("columns are found by name", () => {
  const swapped = parse([["Status", "Title"], ["To watch", "X"]], "Movie");
  assert.equal(swapped[0].title, "X");
  assert.throws(() => parse([["a", "b"]], "Movie"));
});
test("moods", () => {
  assert.equal(names(pool(all, "All", "thriller")), "Not,To,Ing");
  assert.equal(names(pool(all, "All", "drama")), "To");
  assert.equal(names(pool(all, "All", "chill")), "Re");
  assert.equal(names(pool(all, "All", "action")), "Ing");
  assert.equal(names(pool(all, "All", "animation")), "");
  assert.equal(names(pool(all, "Series", "any")), "");
  assert.equal(pool(parse(sheet, "Anime"), "All", "animation").length, 4);
});
test("no repeats until every title has come up, and never twice in a row", () => {
  const seen = new Set();
  let last;
  for (let round = 0; round < 50; round++) {
    const t = pick(all, seen, last);
    assert.notEqual(t.key, last);
    last = t.key;
    if (round === 3) assert.equal(seen.size, 4);
  }
  assert.equal(pick([], seen), null);
  assert.equal(pick([all[0]], seen, all[0].key).title, "Not");
});
