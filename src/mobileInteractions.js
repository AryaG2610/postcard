export function shouldNavigateToTripFromClick(target) {
  return Boolean(target?.closest?.('.row'));
}

export function updateDestination(destinations, selectedId, update) {
  return destinations.map((destination) => {
    if (destination.id !== selectedId) return destination;
    const patch = typeof update === 'function' ? update(destination) : update;
    return { ...destination, ...patch };
  });
}
