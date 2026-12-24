// Position of a product inside a home section. Saved on the product as a hidden tag,
// e.g. "pos:new-arrivals:2" = 2nd in New Arrivals.
const PREFIX = 'pos:';

export const isPositionTag = (tag) => String(tag).startsWith(PREFIX);
export const visibleTags = (product) => (product?.tags || []).filter(t => !isPositionTag(t));

export function positionOf(product, slug) {
  const tag = (product?.tags || []).find(t => String(t).startsWith(`${PREFIX}${slug}:`));
  return tag ? Number(tag.split(':')[2]) || Infinity : Infinity;
}

// Tags with this section's position replaced (position null = removed).
export function tagsWithPosition(product, slug, position) {
  const others = (product.tags || []).filter(t => !String(t).startsWith(`${PREFIX}${slug}:`));
  return position ? [...others, `${PREFIX}${slug}:${position}`] : others;
}

// Products in the order the section shows them.
// New Arrivals: ones you haven't positioned yet lead, newest first (a new upload shows up at the top).
// Other sections: positioned ones lead, the rest keep their original order.
export function sortBySection(products, slug) {
  const newestFirst = slug === 'new-arrivals';
  const list = newestFirst
    ? [...products].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    : [...products];
  const rank = (p) => {
    const at = positionOf(p, slug);
    return newestFirst && at === Infinity ? 0 : at;
  };
  return list.sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)));
}
