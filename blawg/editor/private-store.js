// Private Writing lives in this browser. Use the unlocked editor key in memory
// and store only the revision and an encrypted envelope under each repository.
import { encryptJSON, decryptJSON } from './crypto.js';

const database = 'blawg.editor.writing';
const store = 'workspaces';
const fields = ['plan', 'base', 'ops', 'files', 'baseShas', 'baseFiles', 'head', 'branch', 'warnings'];

function scope(repo) {
  if (typeof repo !== 'string' || !/^[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(repo)) {
    throw new Error('Choose a GitHub repository for private Writing.');
  }
  return repo.toLowerCase();
}

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(database, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(store);
    req.onerror = () => reject(new Error('Could not open private Writing storage in this browser.'));
    req.onsuccess = () => resolve(req.result);
  });
}

// A successful request may still be followed by a failed commit (e.g. quota).
// Resolve only on transaction completion, including when clearing the device.
async function transact(mode, run) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      let failure;
      tx.onabort = () => reject(failure || new Error(tx.error?.name === 'QuotaExceededError'
        ? 'Browser storage is full. Make a private backup before freeing space.'
        : 'Could not finish the private Writing transaction.'));
      const req = run(tx.objectStore(store), error => { failure = error; tx.abort(); });
      tx.oncomplete = () => resolve(req.result);
    });
  } finally { db.close(); }
}

const stale = () => new Error('Private Writing changed in another tab. Reload before saving.');

async function unlock(key, repo, envelope) {
  try {
    const data = await decryptJSON(key, envelope.iv, envelope.ct);
    if (data.repo !== repo || data.revision !== envelope.revision || !Number.isSafeInteger(data.revision)
        || data.revision < 1 || data.version !== 1) throw new Error();
    return { ...data.record, revision: data.revision };
  } catch {
    throw new Error('Could not unlock private Writing. The saved copy is unchanged.');
  }
}

export async function readPrivate(key, repoString) {
  const repo = scope(repoString);
  const envelope = await transact('readonly', table => table.get(repo));
  return envelope === undefined ? null : unlock(key, repo, envelope);
}

export async function writePrivate(key, repoString, expectedRevision, record) {
  const repo = scope(repoString);
  const revision = expectedRevision + 1;
  if (!Number.isSafeInteger(revision) || revision < 1 || !Number.isSafeInteger(expectedRevision)) throw stale();
  // Never serialize the editor session, provider credentials or token vault.
  const data = Object.fromEntries(fields.filter(k => Object.hasOwn(record, k)).map(k => [k, record[k]]));
  const encrypted = await encryptJSON(key, { version: 1, repo, revision, record: data });
  // A reset followed by a new login may reuse a revision under a different key.
  // Authenticate the previous copy outside IDB, then compare inside one write lock.
  let previous;
  if (expectedRevision > 0) {
    previous = await transact('readonly', table => table.get(repo));
    if (previous?.revision !== expectedRevision) throw stale();
    await unlock(key, repo, previous);
  }
  await transact('readwrite', (table, abort) => {
    const req = table.get(repo);
    req.onsuccess = () => {
      const current = req.result;
      if (expectedRevision === 0 ? current !== undefined :
        current?.revision !== expectedRevision || current.iv !== previous.iv) return abort(stale());
      table.put({ revision, ...encrypted }, repo);
    };
    return req;
  });
  return revision;
}

export async function clearPrivate() {
  await transact('readwrite', table => table.clear());
}
