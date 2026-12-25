const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), vm = require("vm"), path = require("path");

// A stand-in for the parts of Google Sheets the script uses.
function open(tabs) {
  const sheet = (name) => {
    const g = tabs[name];
    if (!g) return null;
    return {
      getName: () => name, getLastRow: () => g.length, getMaxRows: () => g.length, insertRowAfter: () => g.push([]),
      getRange: (r, c, n = 1, w = 1) => ({
        getDisplayValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: w }, (_, j) => String(g[r - 1 + i]?.[c - 1 + j] ?? ""))),
        setValue: (v) => { (g[r - 1] ||= [])[c - 1] = v; },
      }),
    };
  };
  const box = {
    SpreadsheetApp: { getActive: () => ({ getSheetByName: sheet }), flush() {} },
    LockService: { getDocumentLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }) },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "Code.gs"), "utf8"), box);
  return { get: () => box.doGet(), post: (o) => box.doPost({ postData: { contents: JSON.stringify(o) } }) };
}
const head = ["SN", "Title", "Year", "Genre", "Status", "Notes"];
const make = () => ({
  // Row 4 on is empty but formatted, with something in a side column, as in a real sheet.
  MovieWatchlist: [head, ["1", "Heat", "1995", "Crime", "Watched", ""], ["2", "Up", "2009", "Animation", "Watched"], ["", "", "", "", "", "", "=side"], []],
  SeriesWatchlist: [head], AnimeWatchlist: [["Status", "Title"], ["Watched", "Akira"]], Stats: [["private"]],
});

test("reads only the three watchlists, without empty rows", () => {
  const r = open(make()).get();
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.tabs), ["MovieWatchlist", "SeriesWatchlist", "AnimeWatchlist"]);
  assert.equal(r.tabs.MovieWatchlist.length, 3);
});
test("adds below the last title, and changes nothing else", () => {
  const t = make(), before = JSON.stringify(t.MovieWatchlist.slice(0, 3));
  assert.deepEqual({ ...open(t).post({ action: "add", type: "Movie", title: "Arrival", year: "2016", genre: "Sci-Fi / Drama", note: "x" }) }, { added: true, ok: true });
  assert.deepEqual(t.MovieWatchlist[3], [3, "Arrival", 2016, "Sci-Fi / Drama", "To watch", "x", "=side"]);
  assert.equal(JSON.stringify(t.MovieWatchlist.slice(0, 3)), before);
  assert.deepEqual(t.MovieWatchlist[4], []);
});
test("works in an empty tab, a full tab and with columns moved", () => {
  const t = make(), s = open(t);
  s.post({ action: "add", type: "Series", title: "Dark" });
  assert.equal(t.SeriesWatchlist[1][1], "Dark");
  s.post({ action: "add", type: "Anime", title: "Monster" });
  assert.deepEqual(t.AnimeWatchlist[2], ["To watch", "Monster"]);
});
test("refuses duplicates, other tabs, other actions, and stores formulas as text", () => {
  const t = make(), s = open(t);
  assert.equal(s.post({ action: "add", type: "Movie", title: "HEAT" }).already, true);
  assert.equal(s.post({ action: "add", type: "Stats", title: "x" }).ok, false);
  assert.equal(s.post({ action: "delete", type: "Movie", title: "Heat" }).ok, false);
  assert.equal(s.post({ action: "add", type: "Movie", title: " " }).ok, false);
  s.post({ action: "add", type: "Movie", title: "=IMPORTXML(1)" });
  assert.equal(t.MovieWatchlist[3][1], "'=IMPORTXML(1)");
});
