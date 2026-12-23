import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeNotebook } from './profile.js';

test('summarizes personal trip stats from the supplied notebook only', () => {
  const stats = summarizeNotebook([
    { status: 'been', type: 'road', days: ['Day 1'], spots: [{ done: true }, { done: false }] },
    { status: 'booked', type: 'place', days: ['Day 1', 'Day 2'], spots: [{ done: true }] },
    { status: 'dreaming', type: 'place', days: [], spots: [] }
  ]);

  assert.deepEqual(stats, {
    destinationCount: 3,
    dreamingCount: 1,
    planningCount: 0,
    bookedCount: 1,
    visitedCount: 1,
    roadTripCount: 1,
    itineraryDayCount: 3,
    completedStopCount: 2,
    stopCount: 3
  });
});

test('handles empty notebooks and incomplete trip details', () => {
  assert.deepEqual(summarizeNotebook([{}, { status: 'planning' }]), {
    destinationCount: 2,
    dreamingCount: 0,
    planningCount: 1,
    bookedCount: 0,
    visitedCount: 0,
    roadTripCount: 0,
    itineraryDayCount: 0,
    completedStopCount: 0,
    stopCount: 0
  });
  assert.equal(summarizeNotebook(null).destinationCount, 0);
});
