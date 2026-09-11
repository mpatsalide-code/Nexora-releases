export const STARTUP_TIMEOUT_MS = 15000;

export function isCatalogUsable({ authLoading = true, dataLoading = true, hasUser = false, hasCatalogItems = false, hasUsableSurface = false } = {}) {
  if (authLoading || dataLoading) return false;
  return !hasUser || hasCatalogItems || hasUsableSurface;
}

export function resolveStartupState({ authLoading, dataLoading, hasUser, hasCatalogItems, hasUsableSurface, recovery = false } = {}) {
  const catalogUsable = isCatalogUsable({ authLoading, dataLoading, hasUser, hasCatalogItems, hasUsableSurface });
  return {
    catalogUsable,
    categoryIndexComplete: catalogUsable,
    showBlockingLoader: !catalogUsable && !recovery,
    showRecovery: !catalogUsable && recovery,
  };
}
