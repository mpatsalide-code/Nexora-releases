export const MAX_VISIBLE_CATEGORIES = 40;

export function filterCategoryOptions(categories = [], query = '') {
  const normalized = String(query || '').trim().toLocaleLowerCase();
  const normalizedCategories = (Array.isArray(categories) ? categories : [])
    .filter((category) => category?.name && String(category.id || category.name) !== 'all')
    .map((category) => ({
      id: String(category.id || category.name),
      name: /^\d+$/.test(String(category.name)) ? `Category ${category.name}` : String(category.name),
      count: Number(category.count || category.items?.length || 0),
    }));
  const matching = normalized
    ? normalizedCategories.filter((category) => category.name.toLocaleLowerCase().includes(normalized))
    : normalizedCategories;
  return {
    total: normalizedCategories.length,
    matchingTotal: matching.length,
    options: matching,
  };
}
