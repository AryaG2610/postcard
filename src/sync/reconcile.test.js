import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCloudSnapshot, destinationsEqual, hasNotebookChangedSince, mergeDestinations, planNotebookSync } from './reconcile.js';

const local = [{ id: 'a', name: 'Local' }];
const cloud = [{ id: 'a', name: 'Cloud' }];

test('uploads local data when the account has no notebook yet', () => {
  assert.deepEqual(planNotebookSync({ local, remote: null, base: null }), { action: 'upload' });
});

test('compares destination objects independently of JSON key order', () => {
  assert.equal(destinationsEqual(
    [{ id: 'a', details: { name: 'Local', tags: ['sea', 'food'] } }],
    [{ details: { tags: ['sea', 'food'], name: 'Local' }, id: 'a' }]
  ), true);
});

test('preserves array order when comparing destinations', () => {
  assert.equal(destinationsEqual(
    [{ id: 'a', spots: ['First', 'Second'] }],
    [{ id: 'a', spots: ['Second', 'First'] }]
  ), false);
});

test('detects local notebook edits made while a sync request is in flight', () => {
  const snapshot = [{ id: 'a', name: 'Local', spots: [] }];
  const edited = [{ id: 'a', name: 'Local', spots: ['New note'] }];

  assert.equal(hasNotebookChangedSince(snapshot, edited), true);
  assert.equal(hasNotebookChangedSince(snapshot, snapshot), false);
});

test('updates the sync snapshot before applying cloud data to the UI', () => {
  const localRef = { current: [{ id: 'old', name: 'Old notebook' }] };
  const next = [{ id: 'next-trip', name: 'Updated notebook' }];
  let observedDuringApply;

  applyCloudSnapshot(localRef, (destinations, userId) => {
    observedDuringApply = { destinations, userId, current: localRef.current };
  }, next, 'user-1');

  assert.deepEqual(observedDuringApply, { destinations: next, userId: 'user-1', current: next });
});

test('adopts a changed cloud notebook when local data matches the last sync', () => {
  const base = { updatedAt: 'one', destinations: local };
  const remote = { updated_at: 'two', destinations: cloud };
  assert.deepEqual(planNotebookSync({ local, remote, base }), { action: 'adopt', remote });
});

test('uploads local changes only when the cloud revision is unchanged', () => {
  const base = { updatedAt: 'one', destinations: cloud };
  const remote = { updated_at: 'one', destinations: cloud };
  assert.deepEqual(planNotebookSync({ local, remote, base }), { action: 'upload', expectedUpdatedAt: 'one' });
});

test('pauses when local and cloud changed since the common base', () => {
  const base = { updatedAt: 'one', destinations: [{ id: 'a', name: 'Before' }] };
  const remote = { updated_at: 'two', destinations: cloud };
  assert.deepEqual(planNotebookSync({ local, remote, base }), { action: 'conflict', remote });
});

test('merges distinct destinations and keeps the local version for matching IDs', () => {
  assert.deepEqual(mergeDestinations(
    [{ id: 'a', name: 'Local' }, { id: 'b', name: 'Local only' }],
    [{ id: 'a', name: 'Cloud' }, { id: 'c', name: 'Cloud only' }]
  ), [
    { id: 'a', name: 'Local' },
    { id: 'c', name: 'Cloud only' },
    { id: 'b', name: 'Local only' }
  ]);
});
