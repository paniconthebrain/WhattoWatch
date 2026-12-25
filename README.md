# What to watch today

Asks how you want to feel tonight, then picks one title. There are two versions:

- **Android app** (`android/`): picks from a watchlist kept on the phone, or suggests something new like what you've watched. Install it and it works: no account, key or sheet to connect.
- **Claude page** (`index.html` and friends): the same picker without suggestions, as a private page on claude.ai that reads the sheet through your Google Sheets connector.

## The Android app

- **My list** picks from the titles marked To watch, Watching or Rewatch. After a pick, "I watched it" updates the list. "See and edit my list" finds, adds and changes titles.
- **Something new** starts from titles marked Watched, Loved it or Rewatch, and skips everything already in the list. Loved it counts for more. A sequel only comes up once you've seen the one before it.
- Movies and series come from a catalogue packed inside the app, so they work offline: about 5,600 movies and 4,000 series, each with the titles most like it. Anime comes live from AniList. None of it needs an account or a key.
- The list is a file on the phone. Android's own backup includes it, and "Save a copy of my list" shares it as text that pastes into a spreadsheet.

## Building it

    node tools/catalogue.js                      # makes android/private/catalogue.json
    node --test                                  # picker, list, suggestions and catalogue
    cd android && gradle testReleaseUnitTest assembleRelease

The first step downloads about half an hour's worth of open data, mostly waiting for Wikipedia's limit on anonymous requests. It continues where it stopped if it is interrupted.

This build starts with an empty list, so it is the one to share. `gradle assembleRelease -Pmine` also packs `android/private/mylist.json`, a list to start with: `[{"type", "title", "year", "genre", "status", "note"}]`. Don't share that one. Updates never overwrite the list on a phone.

Needs JDK 17 or later and the Android SDK (platform 35). To build an update that installs over the old version, set `WTW_KEYSTORE` and `WTW_KEYSTORE_PASSWORD` to the original signing key, and raise `versionCode`. The key and everything in `android/private/` stay out of this repository.

## The Claude page's sheet

Tabs `MovieWatchlist`, `SeriesWatchlist` and `AnimeWatchlist`, with headings SN, Title, Year, Genre, Status and Notes in the first row, in any order. Only the statuses Not watched, To watch, Rewatch and Watching are picked. The app doesn't read this sheet.

## Files

- `picker.js`: which rows count, what each feeling means, how a title is chosen. Both versions use it.
- `android/app/src/main/assets/`: the app's screens. `list.js` keeps the watchlist, `suggest.js` finds something new.
- `tools/collect.js` downloads the open data, `tools/catalogue.js` works out what is alike.
- `android/app/src/main/java/`: the Android shell around them.
- `index.html`, `style.css`, `app.js`, `config.example.js`: the Claude page. It needs the `mcp` capability with the server `Google Sheets` and the tool `get_values`, and a `config.js` with the sheet ID.

## Sources and licences

Movies: [Wikipedia](https://en.wikipedia.org/) (CC BY-SA 4.0) and [Wikidata](https://www.wikidata.org/) (CC0). Series: [TVmaze](https://www.tvmaze.com/) (CC BY-SA 4.0), and Wikipedia for streaming series from South Asia. The catalogue made from them is shortened and rearranged, and is under CC BY-SA 4.0 too. Anime: [AniList](https://anilist.co/). Fonts: Young Serif and Figtree, under the SIL Open Font License.
