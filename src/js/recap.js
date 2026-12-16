// recap.js — pure per-series "catch-up" recap from data already stored:
// watched episodes (titles, your ratings, your notes), top/bottom rated
// episodes, progress and what's next. Built for the moment you return to
// a show after months away, or decide a foggy series is rewatch-ready.
// Episode notes are writing: strip them by passing includeNotes:false.
import { episodeList, episodeProgress, nextUnwatched, seasonSummaries, episodeCode } from './episodes.js';

export function seasonRecap(item, { includeNotes = true } = {}) {
  if (!item || item.type !== 'tv' || item.foggy || item.forgot) return null;
  const eps = episodeList(item);
  const watched = eps.filter(e => e.watched);
  if (!watched.length) return null;
  const rated = watched.filter(e => typeof e.rating === 'number')
    .sort((a, b) => a.season - b.season || a.number - b.number);
  const strip = (e) => ({
    season: e.season, number: e.number, code: episodeCode(e),
    title: e.title || '', rating: typeof e.rating === 'number' ? e.rating : null,
    note: includeNotes ? (e.note || '') : '',
  });
  return {
    item,
    progress: episodeProgress(item),
    seasons: seasonSummaries(item),
    next: nextUnwatched(item),
    lastWatched: watched.slice(-5).map(strip),
    topRated: [...rated].sort((a, b) => b.rating - a.rating).slice(0, 3).map(strip),
    bottomRated: [...rated].sort((a, b) => a.rating - b.rating).slice(0, 3).map(strip),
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
