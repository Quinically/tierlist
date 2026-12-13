#!/usr/bin/env node
// enrich.mjs — pull all metadata for the whole library from the terminal
// and cache it in data/tierlist.json (the app does the same thing quietly
// on launch; this is the explicit, watchable version).
//
//   node scripts/enrich.mjs                 # uses data/tierlist.json
//   TIERLIST_DATA_DIR=/tmp/x node scripts/enrich.mjs
//
// Fill-only: your scores, notes, reviews, episode ratings/notes and
// watched ticks are never overwritten. Writes atomically (tmp + rename,
// previous file kept as .bak) — the same rules as the server.
import { readFileSync, writeFileSync, renameSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeStore } from '../src/js/migrate.js';
import { enrichMissing } from '../src/js/tmdb.js';
import { cacheAllMDBListRatings } from '../src/js/integrations.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.TIERLIST_DATA_DIR || join(ROOT, 'data');
const DATA_FILE = join(DATA_DIR, 'tierlist.json');

if (!existsSync(DATA_FILE)) {
  console.error(`No library at ${DATA_FILE} — open the app once and import/start first.`);
  process.exit(1);
}

const doc = JSON.parse(readFileSync(DATA_FILE, 'utf-8'));
const store = normalizeStore(doc);
console.log(`tierlist enrich — ${store.library.length} titles · data: ${DATA_FILE}`);

let lastPrint = 0;
const updated = await enrichMissing(store, {
  limit: 100000,
  withEpisodes: true,
  withAniList: true,
  withLogos: true,
  onItem: (item, done, total) => {
    if (done - lastPrint >= 10 || done === total - 1) {
      lastPrint = done;
      console.log(`  …${done + 1}/${total} ${item.title}`);
    }
  },
});

// Same once-per-title MDBList ratings warm-up the app runs on launch.
const ratingsUpdated = await cacheAllMDBListRatings(store, {
  limit: 100000,
  onItem: (item, done, total) => {
    if (done === total) console.log(`  …mdb ratings ${done}/${total} ${item.title}`);
  },
});
console.log(`mdb ratings cached — ${ratingsUpdated} titles gained scores`);

const out = { ...store };
const tmp = DATA_FILE + '.enrich-tmp';
if (existsSync(DATA_FILE)) copyFileSync(DATA_FILE, DATA_FILE + '.bak');
writeFileSync(tmp, JSON.stringify(out, null, 1) + '\n', 'utf-8');
renameSync(tmp, DATA_FILE);
console.log(`done — ${updated} titles enriched, saved to ${DATA_FILE} (previous kept as .bak)`);
