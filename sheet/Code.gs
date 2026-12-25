/**
 * Lets the What to watch today app read this sheet and add titles to it.
 * It can touch only this spreadsheet, and only the three watchlist tabs.
 * Whoever has the web app link can use it, so treat the link like a password.
 *
 * @OnlyCurrentDoc
 */
const TABS = { Movie: 'MovieWatchlist', Series: 'SeriesWatchlist', Anime: 'AnimeWatchlist' };

function doGet() {
  return reply_(function () {
    const tabs = {};
    Object.keys(TABS).forEach(function (type) {
      const sheet = tab_(type);
      const rows = Math.max(1, sheet.getLastRow());
      tabs[TABS[type]] = sheet.getRange(1, 1, rows, 6).getDisplayValues()
        .filter(function (row, i) { return i === 0 || row.join('').trim(); });
    });
    return { tabs: tabs };
  });
}

function doPost(e) {
  return reply_(function () {
    const t = JSON.parse(e.postData.contents);
    if (t.action !== 'add') throw new Error('Unknown action');
    const title = text_(t.title, 200);
    if (!title) throw new Error('No title');
    const lock = LockService.getDocumentLock();
    lock.waitLock(10000);
    try {
      const sheet = tab_(t.type);
      const all = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), 6).getDisplayValues();
      const head = all[0].map(function (h) { return h.trim().toLowerCase(); });
      const at = head.indexOf('title');
      if (at < 0) throw new Error('No Title column in ' + sheet.getName());
      let last = 0, sn = 0;
      for (let i = 1; i < all.length; i++) {
        const name = all[i][at].trim();
        if (!name) continue;
        last = i;
        sn = Math.max(sn, Number(all[i][head.indexOf('sn')]) || 0);
        if (name.toLowerCase() === title.toLowerCase()) return { added: false, already: true };
      }
      const row = last + 2;
      if (row > sheet.getMaxRows()) sheet.insertRowAfter(sheet.getMaxRows());
      const values = { sn: sn + 1, title: title, year: Number(t.year) || '', genre: text_(t.genre, 80), status: 'To watch', notes: text_(t.note, 300) };
      head.forEach(function (h, col) {
        if (h in values) sheet.getRange(row, col + 1).setValue(values[h]);
      });
      SpreadsheetApp.flush();
      return { added: true };
    } finally {
      lock.releaseLock();
    }
  });
}

function tab_(type) {
  const sheet = TABS[type] && SpreadsheetApp.getActive().getSheetByName(TABS[type]);
  if (!sheet) throw new Error('Tab not found: ' + (TABS[type] || type));
  return sheet;
}

// Plain text only: a value that starts like a formula is stored as text.
function text_(value, max) {
  const s = String(value == null ? '' : value).trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function reply_(work) {
  let out;
  try { out = work(); out.ok = true; } catch (err) { out = { ok: false, error: String(err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
