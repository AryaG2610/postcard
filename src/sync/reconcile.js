const canonicalize = (value) => {
  if (Array.isArray(value)) return value.map((item) => canonicalize(item));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((childKey) => [childKey, canonicalize(value[childKey])]));
  }
  return value;
};

export const destinationsEqual = (left, right) => JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
export const hasNotebookChangedSince = (snapshot, current) => !destinationsEqual(snapshot, current);

export function applyCloudSnapshot(localRef, onCloudApply, destinations, userId) {
  localRef.current = destinations;
  onCloudApply(destinations, userId);
}

export function planNotebookSync({ local, remote, base, hasLocalNotebook = true }) {
  if (!remote) return { action: 'upload' };
  if (!hasLocalNotebook) return { action: 'adopt', remote };
  if (destinationsEqual(local, remote.destinations)) return { action: 'adopt', remote };
  if (!base) return { action: 'conflict', remote };

  const localChanged = !destinationsEqual(local, base.destinations);
  const remoteChanged = remote.updated_at !== base.updatedAt;

  if (!localChanged && remoteChanged) return { action: 'adopt', remote };
  if (localChanged && !remoteChanged) return { action: 'upload', expectedUpdatedAt: base.updatedAt };
  if (!localChanged && !remoteChanged) return { action: 'current', remote };
  return { action: 'conflict', remote };
}

export function mergeDestinations(local, remote) {
  const merged = new Map((remote || []).map((destination) => [destination.id, destination]));
  for (const destination of local || []) merged.set(destination.id, destination);
  return [...merged.values()];
}
