const NOTEBOOK_KEY = 'off-the-postcard-v2';
const PHOTO_DATABASE = 'postcard-photo-cache';
const SYNC_BASE_PREFIX = 'off-the-postcard-sync-base-v1-';
const CONFLICT_BACKUPS_KEY = 'off-the-postcard-sync-conflict-backups-v1';
const PHOTO_CLEANUP_KEY = 'off-the-postcard-photo-removal-v1';

export function notebookStorageKey(userId) {
  return userId ? `${NOTEBOOK_KEY}-user-${userId}` : NOTEBOOK_KEY;
}

export function withoutPhotoData(destinations) {
  return destinations.map(({ photos, ...destination }) => destination);
}

export function readNotebookForUser(userId, starter, normalize, storage = localStorage) {
  const raw = storage.getItem(notebookStorageKey(userId));
  if (raw === null) return { destinations: [], hasStoredNotebook: false };

  const stored = JSON.parse(raw)?.dests;
  return {
    destinations: loadNotebookDestinations(stored, starter, (item) => normalize(withoutPhotoData([item])[0])),
    hasStoredNotebook: true
  };
}

export function writeNotebookForUser(userId, destinations, storage = localStorage) {
  storage.setItem(notebookStorageKey(userId), JSON.stringify({ dests: withoutPhotoData(destinations) }));
}

export async function removeLegacyPhotoData(storage = globalThis.localStorage, indexedDBApi = globalThis.indexedDB) {
  if (storage.getItem(PHOTO_CLEANUP_KEY) === 'done') return;
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
    .filter((key) => key.startsWith(NOTEBOOK_KEY) || key.startsWith(SYNC_BASE_PREFIX) || key === CONFLICT_BACKUPS_KEY);

  for (const key of keys) {
    const value = JSON.parse(storage.getItem(key));
    if (key.startsWith(NOTEBOOK_KEY) && Array.isArray(value?.dests)) {
      storage.setItem(key, JSON.stringify({ ...value, dests: withoutPhotoData(value.dests) }));
    } else if (key.startsWith(SYNC_BASE_PREFIX) && Array.isArray(value?.destinations)) {
      storage.setItem(key, JSON.stringify({ ...value, destinations: withoutPhotoData(value.destinations) }));
    } else if (key === CONFLICT_BACKUPS_KEY && Array.isArray(value)) {
      storage.setItem(key, JSON.stringify(value.map((backup) => ({
        ...backup,
        ...(Array.isArray(backup?.destinations) ? { destinations: withoutPhotoData(backup.destinations) } : {})
      }))));
    }
  }

  if (!indexedDBApi) {
    storage.setItem(PHOTO_CLEANUP_KEY, 'done');
    return;
  }
  await new Promise((resolve, reject) => {
    const request = indexedDBApi.deleteDatabase(PHOTO_DATABASE);
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error || new Error('Could not remove the legacy local photo cache.'));
    request.onblocked = () => reject(new Error('Could not remove the legacy local photo cache because another app tab still has it open.'));
  });
  storage.setItem(PHOTO_CLEANUP_KEY, 'done');
}

export function loadNotebookDestinations(stored, starter, normalize) {
  if (!Array.isArray(stored)) return [];

  const isRenderableDestination = (item) => item && typeof item.name === 'string' && item.name.trim().length > 0;
  const validStored = stored.filter(isRenderableDestination);
  const starterById = new Map(starter.map((item) => [item.id, item]));
  const mergeMissing = (item) => {
    const starterItem = starterById.get(item.id);
    if (!starterItem) return normalize(item);
    const current = normalize(item);
    return normalize({
      ...starterItem,
      ...current,
      spots: current.spots.length ? current.spots : starterItem.spots,
      days: current.days.length ? current.days : starterItem.days,
      tiers: current.tiers || starterItem.tiers,
      wx: current.wx || starterItem.wx,
      when: current.when || starterItem.when,
      note: current.note || starterItem.note,
      sourceLinks: current.sourceLinks?.length ? current.sourceLinks : starterItem.sourceLinks,
      sourceGuidance: current.sourceGuidance?.version === 2 ? current.sourceGuidance : starterItem.sourceGuidance,
      seasonProfile: current.seasonProfile?.monthLevelSupported ? current.seasonProfile : starterItem.seasonProfile,
      tags: current.tags?.length ? current.tags : starterItem.tags
    });
  };
  return validStored.map(mergeMissing);
}
