import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import { decryptJSON } from '../../blawg/editor/crypto.js';
import { readPrivate, writePrivate, clearPrivate } from '../../blawg/editor/private-store.js';

globalThis.crypto ??= webcrypto;
const require = createRequire(import.meta.url);
try { globalThis.indexedDB = require('fake-indexeddb').indexedDB; }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
const options = { skip: !globalThis.indexedDB && 'Install fake-indexeddb to test private browser storage' };
const repo = 'writer/site';
const key = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const example = {
  plan: { decisions: Array.from({ length: 482 }, (_, i) => ({ id: i, editorNote: 'private-test-note' })) },
  base: { pieces: [] }, ops: [], files: { 'blawg/img/test.jpg': 'private-image' },
  baseShas: {}, baseFiles: [], head: 'initial', branch: 'main', warnings: [],
};

function storedEnvelope() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('blawg.editor.writing', 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const read = db.transaction('workspaces').objectStore('workspaces').get(repo);
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => reject(read.error);
      db.close();
    };
  });
}

test('Writing encrypts the full plan, excludes session credentials and isolates repositories', options, async () => {
  await clearPrivate();
  const k = await key();
  assert.equal(await readPrivate(k, repo), null);
  assert.equal(await writePrivate(k, repo, 0, {
    ...example, secret: { token: 'never-include' }, ai: { keys: 'never-include' }, key: k, revision: 24,
  }), 1);
  const envelope = await storedEnvelope();
  assert.deepEqual(Object.keys(envelope).sort(), ['ct', 'iv', 'revision']);
  assert.doesNotMatch(JSON.stringify(envelope), /private-test-note|private-image|never-include/);
  const payload = await decryptJSON(k, envelope.iv, envelope.ct);
  assert.deepEqual(payload.record, example);
  assert.deepEqual(await readPrivate(k, 'Writer/Site'), { ...example, revision: 1 });
  assert.equal(await readPrivate(k, 'writer/other'), null);
  assert.equal(await writePrivate(k, 'writer/other', 0, example), 1);
  await clearPrivate();
  assert.equal(await readPrivate(k, repo), null);
  assert.equal(await readPrivate(k, 'writer/other'), null);
});

test('Only one simultaneous writer can save a given revision, including the first', options, async () => {
  await clearPrivate();
  const k = await key();
  for (const revision of [0, 1]) {
    const results = await Promise.allSettled(['A', 'B'].map(head =>
      writePrivate(k, repo, revision, { ...example, head })));
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    const winner = results.findIndex(r => r.status === 'fulfilled');
    assert.equal(results[winner].value, revision + 1);
    assert.match(results[1 - winner].reason.message, /another tab/);
    const stored = await readPrivate(k, repo);
    assert.equal(stored.revision, revision + 1);
    assert.equal(stored.head, ['A', 'B'][winner]);
  }
  await assert.rejects(writePrivate(k, repo, 1, example), /another tab/);
  assert.equal((await readPrivate(k, repo)).revision, 2);
});

test('A stale tab cannot replace an unreadable copy after browser reset', options, async () => {
  await clearPrivate();
  const original = await key(), replacement = await key();
  await writePrivate(original, repo, 0, example);
  await clearPrivate();
  await assert.rejects(writePrivate(original, repo, 1, example), /another tab/);
  await writePrivate(replacement, repo, 0, { ...example, head: 'replacement' });
  await assert.rejects(readPrivate(original, repo), /unlock/);
  await assert.rejects(writePrivate(original, repo, 1, example), /unlock/);
  assert.equal((await readPrivate(replacement, repo)).head, 'replacement');
});
