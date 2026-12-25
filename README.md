# What to watch today

Picks one title from a Google Sheets watchlist, for a phone. Filter by type and mood, then spin again.

It runs as a private page on claude.ai and reads the sheet live, read-only, through your own Google Sheets connector. There is no server, API key or build step, and the sheet stays private.

## The sheet

Tabs `MovieWatchlist`, `SeriesWatchlist` and `AnimeWatchlist`, with headings Title, Year, Genre, Status and Notes in the first row, in columns A to F in any order. Only the statuses Not watched, To watch, Rewatch and Watching are picked.

## Files

- `index.html`, `style.css`: the page
- `picker.js`: which rows count, what each mood means, how a title is chosen
- `art.js`: the window scene, whose sky and weather follow the title's mood
- `app.js`: reading the sheet and drawing the pick
- `config.js`: your sheet ID, not in git (copy `config.example.js`)

## Changing it

To change what a mood includes, edit `MOODS` in `picker.js`, then run `node --test`.

To publish, send `index.html`, `style.css`, `picker.js`, `art.js`, `app.js` and `config.js` to the claude.ai artifact. It needs the `mcp` capability with the server `Google Sheets` and the tool `get_values`.
