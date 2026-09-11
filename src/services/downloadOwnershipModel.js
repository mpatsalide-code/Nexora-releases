export function getDownloadOwner(record = {}) {
  return {
    accountId: String(record.accountId || record.ownerId || '').trim(),
    profileId: String(record.profileId || '').trim(),
    sourceId: String(record.sourceId || record.playlistId || '').trim(),
    downloadId: String(record.downloadId || record.id || '').trim(),
  };
}

export function belongsToDownloadScope(record, scope = {}) {
  const owner = getDownloadOwner(record);
  return Boolean(owner.accountId && owner.profileId && owner.downloadId)
    && owner.accountId === String(scope.accountId || '').trim()
    && owner.profileId === String(scope.profileId || '').trim();
}

export function getDownloadIdentityKey(record) {
  const owner = getDownloadOwner(record);
  return [owner.accountId, owner.profileId, owner.sourceId, owner.downloadId].join('::');
}
