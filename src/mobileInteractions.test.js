import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldNavigateToTripFromClick, updateDestination } from './mobileInteractions.js';

test('clicking a map pin does not navigate away from the map', () => {
  const target = { closest: (selector) => selector === '.row' ? null : { className: 'destination-marker' } };
  assert.equal(shouldNavigateToTripFromClick(target), false);
});

test('clicking a place row still opens trip details', () => {
  const row = { className: 'row' };
  assert.equal(shouldNavigateToTripFromClick({ closest: () => row }), true);
});

test('functional destination updates preserve successive text edits', () => {
  const original = [{ id: 'one', days: ['Day '] }, { id: 'two', days: [] }];
  const afterEdits = [...'1 · Land'].reduce(
    (destinations, character) => updateDestination(destinations, 'one', (destination) => ({
      days: [`${destination.days[0]}${character}`]
    })),
    original
  );

  assert.equal(afterEdits[0].days[0], 'Day 1 · Land');
  assert.equal(afterEdits[1], original[1]);
  assert.equal(original[0].days[0], 'Day ');
});
