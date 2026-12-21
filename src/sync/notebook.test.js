import test from 'node:test';
import assert from 'node:assert/strict';
import { hasNotebookForUser, loadNotebookDestinations, readNotebookForUser, writeNotebookForUser } from './notebook.js';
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
  assert.equal(hasNotebookForUser(userA, storage), true);
  assert.equal(hasNotebookForUser(userB, storage), false);
  assert.equal(hasNotebookForUser(null, storage), true);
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
