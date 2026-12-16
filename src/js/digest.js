// digest.js — pure AI taste-digest builder. The prompt is built from a
// privacy-stripped export copy (buildExportDoc: no API keys ever, writing
// per the caller's toggles, unclean titles droppable), so pasting it into a
// local agent or an opt-in OpenRouter call cannot leak credentials or
// excluded writing. Foggy/forgot titles appear as titles + from-memory
// enjoyment only — never with an invented Overall.
import { buildExportDoc } from './exportOptions.js';
import { itemOverall, pillarBreakdown, pillarShares, effectiveOverall, givenOverall, PILLAR_PRESETS } from './scoring.js';
import { computeInsights } from './insights.js';
import { computeTaste } from './taste.js';
import { buildWrapped } from './wrapped.js';

const slim = (i, metrics, state) => ({
  title: i.title,
  year: i.year || null,
  type: i.type || null,
  status: i.status || null,
  overall: effectiveOverall(i, metrics, state),
  given: givenOverall(i),
  pillars: pillarBreakdown(i, metrics),
  genres: i.genres || [],
  ...(i.review ? { review: i.review } : {}),
  ...(i.note ? { oneLiner: i.note } : {}),
});

const SAFE_OPTS = { includeReviews: false, includeNotes: false, includeUncleanTitles: false };
// Safe defaults must survive null/{} callers: normalize here, never widen.
const normalizeOpts = (o) => (o ? { ...SAFE_OPTS, ...o } : { ...SAFE_OPTS });

export function buildDigest(state, exportOpts = null) {
  const clean = buildExportDoc(state, normalizeOpts(exportOpts));
  if (!clean) return null;
  const metrics = clean.metrics || [];
  const lib = clean.library || [];
  const isMemory = (i) => !!(i.foggy || i.forgot);

  const rated = lib
    .filter(i => !isMemory(i))
    .map(i => ({ item: i, overall: effectiveOverall(i, metrics, clean) }))
    .filter(x => x.overall !== null)
    .sort((a, b) => b.overall - a.overall);

  const insights = computeInsights(clean);
  const taste = computeTaste(clean);

  return {
    generatedAt: clean.exportedAt,
    exportedWith: clean.exportedWith,
    preset: PILLAR_PRESETS[clean.pillarPreset]?.label || 'Balanced',
    totals: {
      titles: lib.length,
      rated: rated.length,
      byStatus: insights.statusCounts.map(s => ({ status: s.status, titles: s.total, rated: s.rated, avgOverall: s.avgOverall })),
    },
    tasteDNA: {
      basedOn: taste.dna.basedOn, watchedTotal: taste.dna.watchedTotal,
      topGenres: taste.dna.genres.slice(0, 8),
      balance: taste.balance,
      watchTime: taste.watchTime,
      badges: taste.badges,
      blindSpots: taste.blindSpots,
    },
    pillars: {
      avgLove: insights.pillars.love.avg, avgCraft: insights.pillars.craft.avg, avgMeaning: insights.pillars.meaning.avg,
      lovedMoreThanCraft: insights.pillars.lovedMore.slice(0, 5).map(x => x.title),
      respectedMoreThanEnjoyed: insights.pillars.respectedMore.slice(0, 5).map(x => x.title),
    },
    metricProfile: insights.metricProfile.map(m => ({
      name: m.name, pillar: m.pillar, weight: m.weight, avg: m.avg, scored: m.scored, blank: m.blank, conflicted: m.conflicted,
    })),
    topRated: rated.slice(0, 10).map(x => slim(x.item, metrics, clean)),
    bottomRated: [...rated].sort((a, b) => a.overall - b.overall).slice(0, 5).map(x => slim(x.item, metrics, clean)),
    planningTotal: lib.filter(i => i.status === 'planning').length,
    planning: lib.filter(i => i.status === 'planning').slice(0, 50).map(i => ({ title: i.title, year: i.year || null, type: i.type || null, watchNext: !!i.watchNext })),
    memoryTotal: lib.filter(isMemory).length,
    memoryLane: lib.filter(isMemory).slice(0, 50).map(i => ({
      title: i.title, year: i.year || null, kind: i.foggy ? 'foggy' : 'forgot', memoryEnjoyment: i.memoryEnjoyment ?? null,
    })),
    wrapped: (() => { const w = buildWrapped(clean); return { year: w.year, finished: w.finished, coverage: w.coverage, topGenres: w.topGenres, avgOverall: w.avgOverall }; })(),
  };
}

const SYSTEM = 'You write a concise, honest taste portrait from the JSON data provided. Use only numbers and titles present in the data. Never invent watch dates, scores, or titles. Memory-lane titles have no Overall by design — mention them only as remembered titles. No hype, no generic praise; be specific about patterns (genres, pillars, eras, divergences).';

export function buildDigestPrompt(state, exportOpts) {
  const digest = buildDigest(state, exportOpts);
  if (!digest) return null;
  const prompt = [
    'Write my taste portrait from this data: what I love vs respect, my genre DNA and blind spots, how my taste may have drifted, and 3 specific titles from my own backlog or high-rated list I should revisit or finally watch. Keep it tight.',
    '',
    '```json',
    JSON.stringify(digest, null, 2),
    '```',
  ].join('\n');
  return { system: SYSTEM, prompt, digest };
}

export function buildWrappedPrompt(state, year = null, exportOpts = null) {
  const clean = buildExportDoc(state, normalizeOpts(exportOpts));
  if (!clean) return null;
  const w = buildWrapped(clean, year);
  const prompt = [
    `Write a short, honest Year-in-Review for ${w.year ?? 'my dated finishes'}. Only claim the year where the coverage below supports it.`,
    '',
    '```json',
    JSON.stringify({
      year: w.year, coverage: w.coverage, finished: w.finished, byType: w.byType,
      topGenres: w.topGenres, avgOverall: w.avgOverall, pillars: w.pillars,
      topRated: w.topRated.map(x => ({ title: x.item.title, overall: x.overall })),
      watchDisplay: w.watchDisplay, episodesDatedInYear: w.episodes.datedInYear,
    }, null, 2),
    '```',
  ].join('\n');
  return { system: SYSTEM, prompt, wrapped: w };
}
