# What to watch today

Asks how you want to feel tonight, then picks one title. There are two versions:

- **Android app** (`android/`): picks from your own Google Sheet watchlist, or suggests something new like what you've watched, from TMDB (movies, series) and AniList (anime). One tap adds a suggestion to the sheet.
- **Claude page** (`index.html` and friends): the same picker without suggestions, as a private page on claude.ai that reads the sheet through your Google Sheets connector.

## The sheet

Tabs `MovieWatchlist`, `SeriesWatchlist` and `AnimeWatchlist`, with headings SN, Title, Year, Genre, Status and Notes in the first row, in columns A to F in any order. Only the statuses Not watched, To watch, Rewatch and Watching are picked.

Suggestions start from titles marked Watched or Rewatch. Write "favourite" in a title's Notes to make it count for more. Titles whose notes say things like "didn't like it" are left out.

## Setting up the Android app

**1. Let the app reach your sheet** (once, on a computer)

1. Open the sheet, then Extensions > Apps Script.
2. Replace what's there with all of `sheet/Code.gs`, and save.
3. Deploy > New deployment, and choose the type Web app.
4. Execute as: **Me**. Who has access: **Anyone**. Then Deploy.
5. Authorize it. Google warns that it hasn't verified the app, because you just wrote it yourself: Advanced > Go to project.
6. Copy the web app link, which ends in `/exec`.

Anyone who has that link can read the three watchlist tabs and add titles to them, so treat it like a password. To cut it off, use Deploy > Manage deployments > Archive.

**2. Get a free TMDB key** (for new movies and series; anime works without it)

Sign up at themoviedb.org, then go to Settings > API and request a key for personal use. Either the API key or the longer read access token works.

**3. Install the APK**, open it, paste both into Settings, and tap Save and check.

## Building

    node --test                                  # picker, suggestions and sheet script
    cd android && gradle testReleaseUnitTest assembleRelease

Needs JDK 17 or later and the Android SDK (platform 35). To build an update that installs over the old version, set `WTW_KEYSTORE` and `WTW_KEYSTORE_PASSWORD` to the original signing key, and raise `versionCode`. The key, the sheet link and the TMDB key are never in this repository.

## Files

- `picker.js`: which rows count, what each feeling means, how a title is chosen. Both versions use it.
- `android/app/src/main/assets/`: the app's screens. `suggest.js` talks to TMDB and AniList.
- `android/app/src/main/java/`: the Android shell around them.
- `sheet/Code.gs`: the script that goes into the sheet.
- `index.html`, `style.css`, `app.js`, `config.example.js`: the Claude page. It needs the `mcp` capability with the server `Google Sheets` and the tool `get_values`, and a `config.js` with the sheet ID.

Movie and series data: TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. Anime data: AniList. Fonts: Young Serif and Figtree, under the SIL Open Font License.
