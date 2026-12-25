const test = require("node:test"), assert = require("node:assert");
const Picker = require("../../picker.js"), List = require("../app/src/main/assets/list.js");
const t = (title, status, note = "") => ({ type: "Movie", title, year: "2000", genre: "Drama", status, note });
let file;
const start = () => List.open(file && JSON.parse(JSON.stringify(file)), (all) => (file = all));

test("statuses from the sheet", () => {
  file = null; start();
  List.bring([t("A", "Not watched"), t("B", "watched"), t("C", "Watched", "Favourite"), t("D", "Not Interested"), t("E", "")]);
  assert.deepEqual(List.all().map((x) => x.status), ["To watch", "Watched", "Loved it", "Not interested", "To watch"]);
  assert.deepEqual(List.all().filter(Picker.left).map((x) => x.title), ["A", "E"]);
});
test("packed titles come in once, and what you change stays changed", () => {
  file = null; start();
  const packed = [t("A", "Not watched"), t("C", "Watched", "Favourite")];
  assert.equal(List.bring(packed), 2);
  List.remove("Movie|A|2000");
  List.set("Movie|C|2000", { status: "Watched" });
  start();
  assert.equal(List.bring([...packed, t("New", "To watch")]), 1);
  assert.deepEqual(List.all().map((x) => x.title + ":" + x.status), ["C:Watched", "New:To watch"]);
});
test("adding the same title twice keeps one", () => {
  file = null; start();
  List.add(t("A", "Watched")); List.add(t(" A ", "To watch"));
  assert.deepEqual(List.all().map((x) => x.status), ["Watched"]);
});
test("the copy opens as columns in a spreadsheet", () => {
  file = null; start();
  List.add(t("A", "Watched", "two\nlines\there"));
  assert.equal(List.text(), "Type\tTitle\tYear\tGenre\tStatus\tNotes\nMovie\tA\t2000\tDrama\tWatched\ttwo lines here");
});
