const COMPANY_CREDIT_PATTERN = /\b(?:films?|filmworks|television|televisi[oó]n|studios?|productions?|pictures|entertainment|broadcasting|networks?|distribution|distributor|media|corporation|company|s\.a\.?|ltd\.?|inc\.?|gmbh)\b/i;

export function isLikelyCompanyCredit(name) {
  return COMPANY_CREDIT_PATTERN.test(String(name || '').trim());
}

export function isLikelyPersonName(name) {
  const normalized = String(name || '').replace(/\s+/g, ' ').trim();
  const wordCount = normalized.split(' ').filter(Boolean).length;
  return Boolean(normalized) && normalized.length <= 80 && wordCount <= 7 && !isLikelyCompanyCredit(normalized);
}

export function mergeCastMembers(providerMembers = [], tmdbMembers = []) {
  const byName = new Map();
  [...providerMembers, ...tmdbMembers].forEach((member) => {
    const name = String(member?.name || '').replace(/\s+/g, ' ').trim();
    if (!isLikelyPersonName(name)) return;
    const key = name.toLowerCase();
    const existing = byName.get(key);
    byName.set(key, {
      name: existing?.name || name,
      image: existing?.image || existing?.photo || member?.image || member?.photo || '',
      character: existing?.character || member?.character || '',
    });
  });
  return Array.from(byName.values());
}
