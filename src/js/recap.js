// recap.js — pure per-series "catch-up" recap from data already stored:
// watched episodes (titles, your ratings, your notes), top/bottom rated
// episodes, progress and what's next. Built for the moment you return to
// a show after months away. Memory-lane series get no recap (firewall,
// same as averageEpisodeRating). Episode notes are writing: strip them
// by passing includeNotes:false; notes are truncated either way.
import { episodeList, episodeProgress, nextUnwatched, episodeCode } from './episodes.js';

const trunc = (s, n = 140) => {
  const t = String(s || '');
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

export function seasonRecap(item, { includeNotes = true } = {}) {
  if (!item || item.type !== 'tv' || item.foggy || item.forgot) return null;
  const eps = episodeList(item);
  const watched = eps.filter(e => e.watched);
  if (!watched.length) return null;
  const strip = (e) => ({
    season: e.season, number: e.number, code: episodeCode(e),
    title: e.title || '', rating: typeof e.rating === 'number' ? e.rating : null,
    note: includeNotes ? trunc(e.note || '') : '',
    watchedAt: e.watchedAt || '',
  });
  // Recency is watchedAt, not guide order (guide order only breaks ties
  // and covers undated ticks, which sort last within their tie group).
  const byRecency = [...watched].sort((a, b) =>
    String(b.watchedAt || '').localeCompare(String(a.watchedAt || '')) ||
    (b.season - a.season) || (b.number - a.number));
  const rated = watched.filter(e => typeof e.rating === 'number');
  const topRated = [...rated].sort((a, b) => b.rating - a.rating).slice(0, 3).map(strip);
  let bottomRated = [...rated].sort((a, b) => a.rating - b.rating).slice(0, 3).map(strip);
  if (rated.length < 2 || (topRated[0] && bottomRated[0] && topRated[0].rating === bottomRated[0].rating)) bottomRated = [];
  return {
    item,
    progress: episodeProgress(item),
    next: nextUnwatched(item),
    lastWatched: byRecency.slice(0, 5).map(strip),
    topRated,
    bottomRated,
  };
}

export function recapText(recap) {
  if (!recap) return '';
  const { item, progress, next, lastWatched, topRated, bottomRated } = recap;
  const lines = [`Catch-up: ${item.title}`];
  lines.push(`Progress: ${progress.watched}/${progress.known} regular episodes watched${progress.pct !== null ? ` (${progress.pct}%)` : ''}.`);
  if (lastWatched.length) {
    lines.push('Recently watched:');
    for (const e of lastWatched) lines.push(`- ${e.code} ${e.title}${e.rating !== null ? ` — you: ${e.rating}` : ''}${e.note ? ` · ${e.note}` : ''}`);
  }
  if (topRated.length) lines.push(`Your highest-rated: ${topRated.map(e => `${e.code}${e.rating !== null ? ` (${e.rating})` : ''}`).join(', ')}.`);
  if (bottomRated.length) lines.push(`Your lowest-rated: ${bottomRated.map(e => `${e.code}${e.rating !== null ? ` (${e.rating})` : ''}`).join(', ')}.`);
  lines.push(next ? `Up next: ${episodeCode(next)}${next.title ? ` ${next.title}` : ''}.` : 'No unwatched regular episode is known — you are caught up as far as the guide knows.');
  return lines.join('\n');
}
