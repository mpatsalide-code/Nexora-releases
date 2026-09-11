const fs = require('node:fs/promises');
const path = require('node:path');

const DEFAULT_LIMIT = 60;
const MAX_LIMIT = 200;
const CHUNK_SIZE = 1000;
const titleCollator = new Intl.Collator(undefined, { sensitivity: 'base' });

function normalizeCategoryName(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function categoryKey(value) {
  return normalizeCategoryName(value).toLocaleLowerCase();
}

function safePart(value) {
  return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'default';
}

function withPlaybackUrl(row) {
  if (row.streamUrl || row.url || !['live', 'movie'].includes(row.type)) return row;
  const credentials = row.metadata?.xtream;
  const streamId = row.metadata?.xtreamId;
  if (!credentials?.serverUrl || !credentials.username || !credentials.password || streamId == null) return row;
  const extension = row.metadata?.extension || (row.type === 'live' ? credentials.streamFormat || 'ts' : 'mp4');
  const base = String(credentials.serverUrl).replace(/\/+$/, '');
  const streamUrl = `${base}/${row.type === 'live' ? 'live' : 'movie'}/${encodeURIComponent(credentials.username)}/${encodeURIComponent(credentials.password)}/${encodeURIComponent(streamId)}.${encodeURIComponent(extension)}`;
  return { ...row, streamUrl };
}

class CatalogStore {
  constructor(root) {
    this.root = root;
  }

  contextPath({ accountId, profileId, playlistId }) {
    return path.join(this.root, safePart(accountId), safePart(profileId), safePart(playlistId));
  }

  async replaceContext(identity, recordsByType, categoriesByType = {}) {
    const target = this.contextPath(identity);
    const staging = `${target}.staging-${Date.now()}`;
    await fs.rm(staging, { recursive: true, force: true });
    await fs.mkdir(staging, { recursive: true, mode: 0o700 });
    const manifest = { schemaVersion: 2, ...identity, counts: {}, categories: {}, updatedAt: new Date().toISOString() };
    const categoryMetadata = {};
    for (const [type, records] of Object.entries(recordsByType)) {
      const dir = path.join(staging, type);
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      const list = Array.isArray(records) ? records : [];
      manifest.counts[type] = list.length;
      const categories = {};
      for (let offset = 0, chunk = 0; offset < list.length; offset += CHUNK_SIZE, chunk += 1) {
        const rows = list.slice(offset, offset + CHUNK_SIZE);
        for (const row of rows) {
          const category = String(row.categoryId || row.category || 'Recommended');
          categories[category] = (categories[category] || 0) + 1;
        }
        const file = path.join(dir, `chunk-${String(chunk).padStart(6, '0')}.json`);
        const temp = `${file}.tmp`;
        await fs.writeFile(temp, JSON.stringify(rows), { mode: 0o600 });
        await fs.rename(temp, file);
      }
      manifest.categories[type] = categories;
      categoryMetadata[type] = this.buildCategoryMetadata(identity, type, categoriesByType[type], categories);
    }
    const manifestTemp = path.join(staging, 'manifest.json.tmp');
    await fs.writeFile(manifestTemp, JSON.stringify(manifest, null, 2), { mode: 0o600 });
    await fs.rename(manifestTemp, path.join(staging, 'manifest.json'));
    await fs.writeFile(path.join(staging, 'categories.json.tmp'), JSON.stringify(categoryMetadata, null, 2), { mode: 0o600 });
    await fs.rename(path.join(staging, 'categories.json.tmp'), path.join(staging, 'categories.json'));
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await fs.rm(target, { recursive: true, force: true });
    await fs.rename(staging, target);
    return manifest;
  }

  async ingestContext(identity, streams, categoriesByType = {}) {
    const target = this.contextPath(identity);
    const staging = `${target}.staging-${Date.now()}`;
    await fs.rm(staging, { recursive: true, force: true });
    await fs.mkdir(staging, { recursive: true, mode: 0o700 });
    const manifest = { schemaVersion: 2, ...identity, counts: {}, categories: {}, updatedAt: new Date().toISOString() };
    const categoryMetadata = {};
    for (const [type, source] of Object.entries(streams)) {
      const dir = path.join(staging, type); await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      let chunk = []; let index = 0; manifest.counts[type] = 0; manifest.categories[type] = {};
      for await (const row of source) {
        chunk.push(row); manifest.counts[type] += 1;
        const category = String(row.categoryId || row.category || 'Recommended');
        manifest.categories[type][category] = (manifest.categories[type][category] || 0) + 1;
        if (chunk.length >= CHUNK_SIZE) {
          const file = path.join(dir, `chunk-${String(index++).padStart(6, '0')}.json`);
          await fs.writeFile(`${file}.tmp`, JSON.stringify(chunk), { mode: 0o600 }); await fs.rename(`${file}.tmp`, file); chunk = [];
        }
      }
      if (chunk.length) { const file = path.join(dir, `chunk-${String(index).padStart(6, '0')}.json`); await fs.writeFile(`${file}.tmp`, JSON.stringify(chunk), { mode: 0o600 }); await fs.rename(`${file}.tmp`, file); }
      categoryMetadata[type] = this.buildCategoryMetadata(identity, type, categoriesByType[type], manifest.categories[type]);
    }
    await fs.writeFile(path.join(staging, 'manifest.json.tmp'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
    await fs.rename(path.join(staging, 'manifest.json.tmp'), path.join(staging, 'manifest.json'));
    await fs.writeFile(path.join(staging, 'categories.json.tmp'), JSON.stringify(categoryMetadata, null, 2), { mode: 0o600 });
    await fs.rename(path.join(staging, 'categories.json.tmp'), path.join(staging, 'categories.json'));
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 }); await fs.rm(target, { recursive: true, force: true }); await fs.rename(staging, target);
    return manifest;
  }

  async getManifest(identity) {
    try { return JSON.parse(await fs.readFile(path.join(this.contextPath(identity), 'manifest.json'), 'utf8')); } catch { return null; }
  }

  buildCategoryMetadata(identity, type, supplied = [], counts = {}) {
    const byId = new Map();
    for (const entry of Array.isArray(supplied) ? supplied : []) {
      const categoryId = normalizeCategoryName(entry?.categoryId ?? entry?.category_id ?? entry?.id);
      const name = normalizeCategoryName(entry?.name ?? entry?.categoryName ?? entry?.category_name) || categoryId;
      if (categoryId) byId.set(categoryId, { categoryId, name });
    }
    for (const [categoryId, itemCount] of Object.entries(counts || {})) {
      const id = normalizeCategoryName(categoryId) || 'Recommended';
      if (!byId.has(id)) byId.set(id, { categoryId: id, name: id });
      byId.get(id).itemCount = Number(itemCount) || 0;
    }
    const categories = Array.from(byId.values())
      .filter((category) => category.itemCount > 0)
      .map((category) => ({
        sourceId: String(identity.playlistId),
        mediaType: type,
        categoryId: String(category.categoryId),
        name: category.name,
        normalizedName: categoryKey(category.name),
        itemCount: category.itemCount,
      }))
      .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));
    return [{
      sourceId: String(identity.playlistId),
      mediaType: type,
      categoryId: 'all',
      name: 'All',
      normalizedName: 'all',
      itemCount: Object.values(counts || {}).reduce((total, value) => total + (Number(value) || 0), 0),
    }, ...categories];
  }

  async getCategories(identity, type) {
    const manifest = await this.getManifest(identity);
    if (!manifest?.counts?.[type]) return [];
    let saved = {};
    const file = path.join(this.contextPath(identity), 'categories.json');
    try { saved = JSON.parse(await fs.readFile(file, 'utf8')); } catch { /* Legacy catalog. */ }
    if (Array.isArray(saved[type]) && saved[type].length) return saved[type].filter((entry) => Number(entry.itemCount) > 0);
    // Legacy catalogs have complete counts but no category metadata. Recover
    // just the provider labels, without replacing any media or user data.
    let supplied = [];
    try {
      const rows = JSON.parse(await fs.readFile(path.join(this.contextPath(identity), type, 'chunk-000000.json'), 'utf8'));
      const credentials = rows.find((row) => row.metadata?.xtream?.serverUrl)?.metadata.xtream;
      if (credentials?.username && credentials?.password) {
        supplied = await require('./xtream-catalog-ingest.cjs').fetchCategoryMetadata(credentials, type);
      }
    } catch { /* Offline browsing still exposes every stored category. */ }
    const result = this.buildCategoryMetadata(identity, type, supplied, manifest.categories?.[type] || {});
    if (supplied.length) {
      saved[type] = result;
      await fs.writeFile(`${file}.tmp`, JSON.stringify(saved), { mode: 0o600 });
      await fs.rename(`${file}.tmp`, file);
    }
    return result;
  }

  async getItems(identity, { type, categoryId, filters = {}, search = '', offset = 0, limit = DEFAULT_LIMIT, sort = 'title', withMeta = false } = {}) {
    const manifest = await this.getManifest(identity);
    if (!manifest || !manifest.counts?.[type]) return withMeta ? { items: [], total: 0, offset: 0, limit: 0, hasMore: false, generation: manifest?.updatedAt || null } : [];
    const max = Math.min(Math.max(Number(limit) || DEFAULT_LIMIT, 1), MAX_LIMIT);
    const queryKey = JSON.stringify([this.contextPath(identity), manifest.updatedAt, type, categoryId, filters, search, sort]);
    const pageResult = (rows) => {
      const start = Math.max(0, Number(offset) || 0);
      const items = rows.slice(start, start + max).map(withPlaybackUrl);
      return withMeta ? { items, total: rows.length, offset: start, limit: max, hasMore: start + items.length < rows.length, generation: manifest.updatedAt || null } : items;
    };
    // Keep only the current Live TV or Movies query. Paging and repeated range requests
    // reuse its sorted rows; profile/source/generation/filter changes miss it.
    if (['live', 'movie'].includes(type) && this.liveQueryCache?.key === queryKey) return pageResult(this.liveQueryCache.rows);
    const matches = [];
    const count = manifest.counts[type];
    for (let chunk = 0; chunk * CHUNK_SIZE < count; chunk += 1) {
      try {
        const rows = JSON.parse(await fs.readFile(path.join(this.contextPath(identity), type, `chunk-${String(chunk).padStart(6, '0')}.json`), 'utf8'));
        const normalizedSearch = String(search || '').trim().toLowerCase();
        const filtered = rows.filter((row) => {
          const selectedCategory = categoryId || filters.categoryId || filters.category;
          if (selectedCategory && String(selectedCategory) !== 'all' && String(row.categoryId || row.category || 'Recommended') !== String(selectedCategory)) return false;
          if (filters.year && !String(row.year || row.releaseYear || row.metadata?.year || '').includes(String(filters.year))) return false;
          if (filters.language && !JSON.stringify(row).toLowerCase().includes(String(filters.language).toLowerCase())) return false;
          if (!normalizedSearch) return true;
          return [row.title, row.name, row.seriesTitle, row.category, row.genre, row.groupTitle, row.metadata?.genre, row.metadata?.displayCategory]
            .filter(Boolean).join(' ').toLowerCase().includes(normalizedSearch);
        });
        matches.push(...filtered);
      } catch { break; }
    }
    const stableId = (row) => String(row.id || row.metadata?.xtreamId || '');
    const titleCompare = (a, b) => titleCollator.compare(String(a.title || a.name || ''), String(b.title || b.name || '')) || stableId(a).localeCompare(stableId(b));
    const yearValue = (row) => Number.parseInt(String(row.year || row.releaseYear || row.metadata?.year || ''), 10) || 0;
    if (sort === 'title') matches.sort(titleCompare);
    else if (sort === 'year') matches.sort((a, b) => yearValue(b) - yearValue(a) || titleCompare(a, b));
    else matches.sort((a, b) => Number(a.metadata?.providerIndex ?? a.providerIndex ?? 0) - Number(b.metadata?.providerIndex ?? b.providerIndex ?? 0) || stableId(a).localeCompare(stableId(b)));
    if (['live', 'movie'].includes(type)) this.liveQueryCache = { key: queryKey, rows: matches };
    return pageResult(matches);
  }

  async getItem(identity, type, itemId) {
    const manifest = await this.getManifest(identity);
    const count = Number(manifest?.counts?.[type] || 0);
    for (let chunk = 0; chunk * CHUNK_SIZE < count; chunk += 1) {
      try {
        const rows = JSON.parse(await fs.readFile(path.join(this.contextPath(identity), type, `chunk-${String(chunk).padStart(6, '0')}.json`), 'utf8'));
        const found = rows.find((row) => String(row.id) === String(itemId));
        if (found) return found;
      } catch { return null; }
    }
    return null;
  }

  async dispose(identity) { await fs.rm(this.contextPath(identity), { recursive: true, force: true }); }
}

module.exports = { CatalogStore, DEFAULT_LIMIT, MAX_LIMIT, CHUNK_SIZE };
