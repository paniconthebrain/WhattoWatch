# What to watch today

Picks one title from a Google Sheets watchlist, for a phone. It asks how you want to feel tonight; tap a feeling and its colour fills the screen with a title. Then spin again, or change how you feel.

It runs as a private page on claude.ai and reads the sheet live, read-only, through your own Google Sheets connector. There is no server, API key or build step, and the sheet stays private.

## The sheet

Tabs `MovieWatchlist`, `SeriesWatchlist` and `AnimeWatchlist`, with headings Title, Year, Genre, Status and Notes in the first row, in columns A to F in any order. Only the statuses Not watched, To watch, Rewatch and Watching are picked.

## Files

- `index.html`, `style.css`: the page
- `picker.js`: which rows count, what each mood means, how a title is chosen
- `app.js`: reading the sheet and drawing the pick
- `config.js`: your sheet ID, not in git (copy `config.example.js`)

## Changing it

To change what a feeling is called or includes, edit `MOODS` in `picker.js` (its colour is in `style.css`), then run `node --test`.

To publish, send `index.html`, `style.css`, `picker.js`, `app.js` and `config.js` to the claude.ai artifact. It needs the `mcp` capability with the server `Google Sheets` and the tool `get_values`.
