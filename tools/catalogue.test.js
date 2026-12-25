const test = require("node:test"), assert = require("node:assert"), { short } = require("./catalogue.js");
test("long descriptions end at a sentence", () => {
  assert.equal(short("a  b\nc"), "a b c");
  const s = "One long sentence about a town and its people. ".repeat(20);
  assert.ok(short(s).length <= 340 && short(s).endsWith("people."));
  assert.ok(short("word ".repeat(200)).endsWith("word…"));
});
