import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNotebookDestinations, readNotebookForUser, removeLegacyPhotoData, withoutPhotoData, writeNotebookForUser } from './notebook.js';
import { planNotebookSync } from './reconcile.js';

const starter = [{ id: 'starter', name: 'Starter place', spots: ['A suggestion'] }];
const normalize = (item) => ({ ...item, spots: item.spots || [], days: item.days || [] });

test('a fresh installation starts empty and creates an empty new-account notebook', () => {
  for (const stored of [undefined, []]) {
    const local = loadNotebookDestinations(stored, starter, normalize);
    assert.deepEqual(local, []);
    assert.deepEqual(planNotebookSync({ local, remote: null, base: null }), { action: 'upload' });
  }
});

test('a returning account keeps its saved local destinations and adopts matching cloud data', () => {
  const saved = [{ id: 'mine', name: 'My saved trip', spots: ['Keep this'] }];
  const local = loadNotebookDestinations(saved, starter, normalize);
  const remote = { updated_at: 'revision-1', destinations: local };

  assert.deepEqual(planNotebookSync({ local, remote, base: null }), { action: 'adopt', remote });
  assert.equal(planNotebookSync({ local: [], remote, base: null }).action, 'conflict');
});

test('local notebooks are isolated by user and never seed another account', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const userA = 'user-a';
  const userB = 'user-b';
  const savedA = [{ id: 'a-trip', name: 'Account A trip', spots: ['Private note'] }];
  writeNotebookForUser(userA, savedA, storage);
  writeNotebookForUser(null, [{ id: 'legacy', name: 'Device-only trip' }], storage);
  const localA = readNotebookForUser(userA, starter, normalize, storage);
  const localB = readNotebookForUser(userB, starter, normalize, storage);
  const remoteA = { updated_at: 'a-revision', destinations: localA.destinations };
  const remoteByUser = { [userA]: remoteA, [userB]: null };

  assert.equal(localA.hasStoredNotebook, true);
  assert.equal(localA.destinations[0].name, 'Account A trip');
  assert.deepEqual(localB, { destinations: [], hasStoredNotebook: false });
  assert.equal(readNotebookForUser(userB, starter, normalize, storage).hasStoredNotebook, false);
  assert.equal(readNotebookForUser(null, starter, normalize, storage).hasStoredNotebook, true);
  assert.deepEqual(
    planNotebookSync({ local: localA.destinations, remote: remoteByUser[userA], base: null, hasLocalNotebook: localA.hasStoredNotebook }),
    { action: 'adopt', remote: remoteA }
  );
  assert.deepEqual(
    planNotebookSync({ local: localB.destinations, remote: remoteByUser[userB], base: null, hasLocalNotebook: localB.hasStoredNotebook }),
    { action: 'upload' }
  );
});

test('an existing cloud notebook is adopted when this device has no cache for that account', () => {
  const remote = { updated_at: 'revision-1', destinations: [{ id: 'mine', name: 'Saved remotely' }] };

  assert.deepEqual(
    planNotebookSync({ local: [], remote, base: null, hasLocalNotebook: false }),
    { action: 'adopt', remote }
  );
  assert.deepEqual(
    planNotebookSync({
      local: [],
      remote,
      base: { updatedAt: 'older-revision', destinations: [{ id: 'mine', name: 'Previously saved' }] },
      hasLocalNotebook: false
    }),
    { action: 'adopt', remote }
  );
});

test('a cache written during account selection does not mask a missing pre-sync cache', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const userId = 'user-a';
  const beforeSelection = readNotebookForUser(userId, starter, normalize, storage);
  const remote = { updated_at: 'revision-1', destinations: [{ id: 'mine', name: 'Saved remotely' }] };

  assert.equal(beforeSelection.hasStoredNotebook, false);
  writeNotebookForUser(userId, beforeSelection.destinations, storage);
  assert.equal(readNotebookForUser(userId, starter, normalize, storage).hasStoredNotebook, true);
  assert.deepEqual(
    planNotebookSync({
      local: beforeSelection.destinations,
      remote,
      base: null,
      hasLocalNotebook: beforeSelection.hasStoredNotebook
    }),
    { action: 'adopt', remote }
  );
});

test('stored starter data remains available and retains existing catalog enrichment', () => {
  const local = loadNotebookDestinations(
    [{ id: 'starter', name: 'Starter place', spots: [] }],
    starter,
    normalize
  );

  assert.equal(local.length, 1);
  assert.equal(local[0].name, 'Starter place');
  assert.deepEqual(local[0].spots, ['A suggestion']);
});

test('legacy photos are removed while retaining destinations and all non-photo notebook data', () => {
  const legacy = [{
    id: 'my-trip',
    name: 'My saved trip',
    note: 'Keep my note',
    photos: [{ id: 'legacy-photo', storagePath: 'user/trip/photo' }]
  }];
  const cleaned = withoutPhotoData(legacy);

  assert.deepEqual(cleaned, [{ id: 'my-trip', name: 'My saved trip', note: 'Keep my note' }]);
  assert.equal(legacy[0].photos.length, 1);
});

test('local notebook reads and writes do not retain legacy photo metadata', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  storage.setItem('off-the-postcard-v2-user-user-a', JSON.stringify({
    dests: [{ id: 'my-trip', name: 'My saved trip', photos: [{ id: 'old-photo' }] }]
  }));

  const loaded = readNotebookForUser('user-a', starter, normalize, storage);
  assert.equal(loaded.hasStoredNotebook, true);
  assert.deepEqual(loaded.destinations, [{ id: 'my-trip', name: 'My saved trip', spots: [], days: [] }]);

  writeNotebookForUser('user-a', loaded.destinations, storage);
  assert.equal(JSON.parse(storage.getItem('off-the-postcard-v2-user-user-a')).dests[0].photos, undefined);
});

test('one-time local cleanup removes photos from every account cache and deletes cached image bytes', async () => {
  const values = new Map([
    ['off-the-postcard-v2-user-a', JSON.stringify({ dests: [{ id: 'a', name: 'Trip A', photos: [{ id: 'p-a' }] }] })],
    ['off-the-postcard-v2-user-b', JSON.stringify({ dests: [{ id: 'b', name: 'Trip B', note: 'keep', photos: [{ id: 'p-b' }] }] })],
    ['off-the-postcard-sync-base-v1-user-a', JSON.stringify({ updatedAt: 'revision', destinations: [{ id: 'a', name: 'Trip A', photos: [{ id: 'p-a' }] }] })],
    ['off-the-postcard-sync-conflict-backups-v1', JSON.stringify([{ userId: 'user-b', destinations: [{ id: 'b', name: 'Trip B', photos: [{ id: 'p-b' }] }] }])],
    ['off-the-postcard-theme', 'dark']
  ]);
  const storage = {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] || null; },
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); }
  };
  let deletedDatabase;
  const indexedDBApi = {
    deleteDatabase(name) {
      deletedDatabase = name;
      const request = {};
      queueMicrotask(() => request.onsuccess());
      return request;
    }
  };

  await removeLegacyPhotoData(storage, indexedDBApi);

  assert.equal(deletedDatabase, 'postcard-photo-cache');
  assert.equal(JSON.parse(values.get('off-the-postcard-v2-user-a')).dests[0].photos, undefined);
  assert.equal(JSON.parse(values.get('off-the-postcard-v2-user-b')).dests[0].note, 'keep');
  assert.equal(JSON.parse(values.get('off-the-postcard-v2-user-b')).dests[0].photos, undefined);
  assert.equal(JSON.parse(values.get('off-the-postcard-sync-base-v1-user-a')).destinations[0].photos, undefined);
  assert.equal(JSON.parse(values.get('off-the-postcard-sync-conflict-backups-v1'))[0].destinations[0].photos, undefined);
  assert.equal(values.get('off-the-postcard-theme'), 'dark');
});
