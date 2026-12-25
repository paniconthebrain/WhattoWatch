const test = require("node:test"), assert = require("node:assert");
const { article } = require("./collect.js"), { build, genresOf, story, short, score } = require("./catalogue.js");

const page = (title, year, kind, plot, cats) => `{{Short description|x}}{{Infobox film|name={{lang|en|${title}}}|starring={{ubl|[[A]]|[[B]]}}}}
'''''${title}''''' (stylized as '''''${title.toUpperCase()}!''''') is a ${year} American ${kind} film directed by [[Jo Lee (director)|Jo Lee]].<ref name="a">{{cite web|title=x}}</ref> The film follows ${plot}&nbsp;It was released in ${year} and grossed $5 million. It won two awards.

[[File:x.jpg|thumb|A [[poster]] of it]]
==Plot==
Once, ${plot}
===Later===
The end.
==Cast==
* [[Someone]]
[[Category:${year} films]]${cats.map((c) => `[[Category:${c}|*]]`).join("")}`;

test("an article gives its introduction, plot and categories", () => {
  const a = article(page("Vault", 1999, "[[heist film|heist]]", "a [[bank]] robber who wants out.", ["American heist films"]));
  assert.match(a.intro, /^Vault \(stylized as VAULT!\) is a 1999 American heist film directed by Jo Lee\. The film follows a bank robber who wants out\. It was/);
  assert.ok(!/poster|cite|Infobox/.test(a.intro));
  assert.equal(a.plot, "Once, a bank robber who wants out.\nThe end.");
  assert.deepEqual(a.categories, ["1999 films", "American heist films"]);
});
test("genres: what the article says first, then what most sources agree on", () => {
  assert.deepEqual(genresOf("1995 American epic crime drama film", ["crime films", "thriller film", "crime thriller films", "comedy film"]), ["Crime", "Drama", "Thriller"]);
  assert.deepEqual(genresOf("live-action romantic comedy film", []), ["Romance", "Comedy"]);
  assert.deepEqual(genresOf("black comedy thriller film", []), ["Thriller", "Comedy"]);
  assert.deepEqual(genresOf("1999 American film", ["comedy films", "comedy film", "thriller films", "thriller film"]), ["Thriller", "Comedy"]);
});
test("the description is the story, not the box office", () => {
  const intro = "Vault is a 1999 film directed by Dr. Jo B. Lee. The film follows Max (Al Pacino), a robber who wants out. He meets a cop. It was released in May and grossed $5 million.";
  assert.equal(story(intro), "The film follows Max, a robber who wants out. He meets a cop.");
  assert.equal(story("Vault is a 1999 film. It won two awards.", "Max robs a bank in broad daylight, and nobody in the town will say who he is."), "Max robs a bank in broad daylight, and nobody in the town will say who he is.");
  assert.equal(story("Oh Boy! Max Runs is a 1999 comedy film. It follows Max, who runs.", "", "Oh Boy! Max Runs"), "It follows Max, who runs.");
  assert.ok(short("word ".repeat(200)).endsWith("word…"));
});
test("scores", () => {
  assert.deepEqual(score([["87%", "Q105584", "Q108403393"], ["8.1/10", "Q105584", "Q108403540"], ["74/100", "Q150248", "Q106515043"]]), [7.8, "87% on Rotten Tomatoes"]);
  assert.deepEqual(score([["70/100", "Q150248", ""]]), [7, "70 out of 100 on Metacritic"]);
  assert.deepEqual(score([]), [0, ""]);
});
test("a small catalogue", () => {
  const heist = "a bank robber who plans one last robbery with a crooked detective.", farm = "a lonely farmer who raises an orphaned lamb through a hard winter.";
  const films = [["Q1", "Vault", 1999, "heist", heist, ["American heist films", "Films about bank robbery"]], ["Q2", "Vault 2", 2003, "heist", heist, ["American heist films", "Films about bank robbery", "American sequel films"]],
    ["Q3", "The Safe", 2005, "heist", heist, ["2000s heist films", "Films about bank robbery"]], ["Q4", "Lamb", 2001, "drama", farm, ["Films about farmers", "American drama films"]], ["Q5", "Snow", 2009, "drama", farm, ["Films about farmers", "2009 drama films"]],
    ["Q6", "Nude", 1980, "drama", farm, ["American pornographic films"]], ["Q7", "Kiki the Movie", 1989, "fantasy", farm, ["1989 anime films"]]];
  const about = Object.fromEntries(films.map(([id, t, y]) => [id, { page: t + " (film)", year: String(y), name: t, original: "", other: [], scores: [["90%", "Q105584", ""]], after: id === "Q2" ? ["Q1"] : undefined }]));
  const wiki = Object.fromEntries(films.map(([, t, y, k, p, c]) => [t + " (film)", article(page(t, y, k, p, c))]));
  const show = [{ maze: 7, title: "Farm Life", year: "2010", kind: "Scripted", genres: ["Drama", "Medical"], rating: 8.2, weight: 90, language: "English", imdb: "", summary: "<p><b>Farm Life</b> is about a vet &amp; her cows.</p>", poster: "https://static.tvmaze.com/uploads/images/original_untouched/1/2.jpg" }];
  const c = build({ film: films.map(([id], i) => ({ id, links: 50 - i })), show, ids: {}, about, genres: {}, wiki });
  assert.deepEqual(c.Movie.map((r) => r[0]), ["Vault", "Vault 2", "The Safe", "Lamb", "Snow"]);
  const [vault, second, , lamb] = c.Movie;
  assert.deepEqual([vault[2], vault[3], vault[5], vault[8], vault[10]], ["1999", "Crime", "90% on Rotten Tomatoes", "Vault (film)", -1]);
  assert.equal(second[10], 0);
  assert.equal(c.Movie[lamb[9][0]][0], "Snow");
  assert.deepEqual(vault[9].slice(0, 2).map((i) => c.Movie[i][0]).sort(), ["The Safe", "Vault 2"]);
  assert.deepEqual(c.Series[0].slice(0, 9), ["Farm Life", 0, "2010", "Drama", 8.2, "8.2 out of 10", "Farm Life is about a vet & her cows.", "1/2.jpg", 7]);
});
