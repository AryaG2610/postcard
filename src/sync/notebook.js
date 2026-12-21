const NOTEBOOK_KEY = 'off-the-postcard-v2';

export function notebookStorageKey(userId) {
  return userId ? `${NOTEBOOK_KEY}-user-${userId}` : NOTEBOOK_KEY;
}

export function hasNotebookForUser(userId, storage = localStorage) {
  return storage.getItem(notebookStorageKey(userId)) !== null;
}

export function readNotebookForUser(userId, starter, normalize, storage = localStorage) {
  const raw = storage.getItem(notebookStorageKey(userId));
  if (raw === null) return { destinations: [], hasStoredNotebook: false };

  const stored = JSON.parse(raw)?.dests;
  return {
    destinations: loadNotebookDestinations(stored, starter, normalize),
    hasStoredNotebook: true
  };
}

export function writeNotebookForUser(userId, destinations, storage = localStorage) {
  storage.setItem(notebookStorageKey(userId), JSON.stringify({ dests: destinations }));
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
