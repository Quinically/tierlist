import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8791;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'tierlist-test-'));
let server;

async function api(path, opts) {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`, opts);
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; }
  catch { return { status: res.status, body: text }; }
}

before(async () => {
  server = spawn('python3', ['server.py', String(PORT)], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, TIERLIST_DATA_DIR: DATA_DIR },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    try {
      const h = await api('/api/health');
      if (h.status === 200) return;
    } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});

after(() => { server?.kill(); });

test('health reports the sandboxed data file', async () => {
  const h = await api('/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.body.ok, true);
  assert.equal(h.body.dataFile, join(DATA_DIR, 'tierlist.json'));
  assert.equal(h.body.exists, false);
});

test('ping endpoint keeps the server awake', async () => {
  const p = await api('/api/ping');
  assert.equal(p.status, 200);
  assert.equal(p.body.ok, true);
  const post = await api('/api/ping', { method: 'POST' });
  assert.equal(post.status, 200);
});

test('screenshots round-trip: put, list, fetch, delete', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const folder = encodeURIComponent('Death Note');
  const put = await api(`/api/screenshots/${folder}/peak-1.png`, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png' },
    body: png,
  });
  assert.equal(put.status, 201);
  assert.equal(put.body.name, 'peak-1.png');

  const list = await api(`/api/screenshots/${folder}`);
  assert.deepEqual(list.body.files, ['peak-1.png']);

  const got = await fetch(`http://127.0.0.1:${PORT}/screenshots/${folder}/peak-1.png`);
  assert.equal(got.status, 200);
  const bytes = Buffer.from(await got.arrayBuffer());
  assert.deepEqual(bytes, png);

  const del = await api(`/api/screenshots/${folder}/peak-1.png`, { method: 'DELETE' });
  assert.equal(del.status, 200);
  const list2 = await api(`/api/screenshots/${folder}`);
  assert.deepEqual(list2.body.files, []);
});

test('urlencoded filenames resolve (spaces, parens)', async () => {
  const png = Buffer.from('pretend-png-bytes');
  const name = encodeURIComponent('Light_(Evil_Laugh)_11112026_1448.jpg');
  const folder = encodeURIComponent('Death Note');
  const put = await api(`/api/screenshots/${folder}/${name}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/jpeg' },
    body: png,
  });
  assert.equal(put.status, 201);
  const got = await fetch(`http://127.0.0.1:${PORT}/screenshots/${folder}/${name}`);
  assert.equal(got.status, 200);
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), png);
  // clean up
  await api(`/api/screenshots/${folder}/${name}`, { method: 'DELETE' });
});

test('screenshot routes refuse traversal and junk', async () => {
  const png = Buffer.from('x');
  for (const raw of ['/api/screenshots/..%2F..%2Fetc/evil.png', '/api/screenshots/%2E%2E%2Fevil.png', '/api/screenshots/ok/../../escape.png']) {
    const res = await fetch(`http://127.0.0.1:${PORT}${raw}`, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: png });
    assert.notEqual(res.status, 201, `must not store: ${raw}`);
  }
  const badExt = await api(`/api/screenshots/ok/notes.txt`, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: 'hello' });
  assert.equal(badExt.status, 415);
});

test('data starts absent (204), then round-trips', async () => {
  const missing = await api('/api/data');
  assert.equal(missing.status, 204);

  const doc = { library: [{ id: 'x1', title: 'Roundtrip', status: 'watching' }], metrics: [{ id: 'm', name: 'Story', weight: 2 }] };
  const put = await api('/api/data', { method: 'PUT', body: JSON.stringify(doc) });
  assert.equal(put.status, 200);
  assert.equal(put.body.titles, 1);

  const got = await api('/api/data');
  assert.equal(got.status, 200);
  assert.equal(got.body.library[0].title, 'Roundtrip');
});

test('second write keeps a .bak of the first', async () => {
  const doc = { library: [{ id: 'x2', title: 'Second copy' }] };
  await api('/api/data', { method: 'PUT', body: JSON.stringify(doc) });
  const bak = JSON.parse(readFileSync(join(DATA_DIR, 'tierlist.json.bak'), 'utf8'));
  assert.equal(bak.library[0].title, 'Roundtrip');
});

test('garbage writes are rejected and do not clobber the store', async () => {
  const bad = await api('/api/data', { method: 'PUT', body: 'not json' });
  assert.equal(bad.status, 400);
  const wrongShape = await api('/api/data', { method: 'PUT', body: '{"nope": true}' });
  assert.equal(wrongShape.status, 400);
  const got = await api('/api/data');
  assert.equal(got.body.library[0].title, 'Second copy');
});

test('proxy-image rejects non-TMDB hosts (never an open proxy)', async () => {
  const evil = await api(`/api/proxy-image?u=${encodeURIComponent('https://evil.example.com/t/p/w500/x.jpg')}`);
  assert.equal(evil.status, 400);
  const noPath = await api(`/api/proxy-image?u=${encodeURIComponent('https://image.tmdb.org/api/data')}`);
  assert.equal(noPath.status, 400);
  const missing = await api('/api/proxy-image');
  assert.equal(missing.status, 400);
});

test('DELETE archives instead of destroying', async () => {
  const del = await api('/api/data', { method: 'DELETE' });
  assert.equal(del.status, 200);
  const archived = readdirSync(DATA_DIR).filter(f => f.startsWith('tierlist.json.erased-'));
  assert.equal(archived.length, 1);
  const gone = await api('/api/data');
  assert.equal(gone.status, 204);
});
