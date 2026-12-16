// exportOptions.js — pure shaping for exported copies of the library.
// The live store is never touched: stripping happens on a deep clone, so an
// export shared with a friend (or pasted into an AI) can leave your writing
// behind while the library itself keeps everything.
//
// Options (all optional):
//   includeReviews       — item.review (the long review).       default true
//   includeNotes         — item.note (the one-liner).           default true
//   includeUncleanTitles — titles flagged hideInClean           default true
//   includeScores        — metric scores, Given rating, externals default true
//   includeEpisodes      — episode data + frames lists          default true
// Excluded fields are deleted from the copy (normalizeStore backfills '' on
// import) and excluded unclean titles are dropped from it entirely. Episode
// notes are writing too, so they strip with the one-liners toggle; episode
// scores, the marked rating and tags always ride along — they are data.
// Whenever options are passed (i.e. any downloaded export), secrets are
// ALWAYS redacted — TMDB key, MDBList key, TVDB key+PIN, AIOStreams base —
// so a shared file can never carry credentials; the on-disk store is
// untouched (internal saves pass no options and keep byte-for-byte shape).
// The copy carries `exportedWith` saying what was left in.

export function buildExportDoc(state, options = null) {
  if (!state) return null;
  const doc = JSON.parse(JSON.stringify(state));
  doc.exportedAt = new Date().toISOString();
  if (options) {
    const includeReviews = options.includeReviews !== false;
    const includeNotes = options.includeNotes !== false;
    const includeUncleanTitles = options.includeUncleanTitles !== false;
    const includeScores = options.includeScores !== false;
    const includeEpisodes = options.includeEpisodes !== false;
    if (!includeUncleanTitles) doc.library = (doc.library || []).filter(i => !i.hideInClean);
    for (const item of doc.library || []) {
      if (!includeReviews) delete item.review;
      if (!includeScores) {
        delete item.scores; delete item.weights; delete item.rating;
        delete item.mdblistRating; delete item.mdblistState;
        delete item.externalRatings; delete item.anilist; delete item.tmdbVote;
      }
      if (!includeEpisodes) {
        item.episodes = {}; item.seasons = []; item.nextEpisode = null;
        item.screenshots = []; delete item.frameMeta; delete item.frameTags;
      }
      if (!includeNotes) {
        delete item.note;
        for (const ep of Object.values(item.episodes || {})) if (ep) delete ep.note;
        delete item.frameMeta;
        delete item.frameTags;
        delete item.progress;
        delete item.watchStarted;
        delete item.watchFinished;
      }
    }
    doc.apiKey = '';
    if (doc.integrations) {
      if (doc.integrations.mdblist) doc.integrations.mdblist.apiKey = '';
      if (doc.integrations.tvdb) { doc.integrations.tvdb.apiKey = ''; doc.integrations.tvdb.pin = ''; }
      if (doc.integrations.aiostreams) doc.integrations.aiostreams.baseUrl = '';
      if (doc.integrations.openrouter) doc.integrations.openrouter.apiKey = '';
    }
    // Legacy top-level secret spellings (older saves / hand-edited files) must
    // never ride along either — normalizeStore folds them into integrations
    // and purges them from the live store, but be/delete-defensive here too.
    for (const k of ['traktClientId', 'traktClientSecret', 'traktAccessToken', 'traktRefreshToken', 'traktTokenExpiry', 'mdblistApiKey', 'tvdbApiKey', 'tvdbPin', 'aioStreamsBase']) delete doc[k];
    for (const k of Object.keys(doc)) if (/secret|token/i.test(k)) delete doc[k];
    doc.exportedWith = { reviews: includeReviews, notes: includeNotes, uncleanTitles: includeUncleanTitles, scores: includeScores, episodes: includeEpisodes, secretsRedacted: true };
  }
  return doc;
}
