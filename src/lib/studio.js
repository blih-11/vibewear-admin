import studio from '../data/studioTemplates.json';

// Build Your Fit types. product.studio = { enabled: true|false|null, template: 'longsleeve' or 'jacket,hoodie' }.
// What is set on the product always wins; name/category/tags are only used when nothing is set.
export const TEMPLATES = studio.templates;
export const TYPE_LABEL = {
  tee: 'Short sleeve', longsleeve: 'Long sleeve', tank: 'Sleeveless', hoodie: 'Hoodie',
  jacket: 'Jacket', shirt: 'Short sleeve shirt', shirtlong: 'Long sleeve shirt', vest: 'Vest', crewneck: 'Crewneck', pants: 'Pants', shorts: 'Shorts',
};
export const parseTypes = (value) => String(value || '').split(',').map((s) => s.trim()).filter(Boolean);
// Types that describe ONE garment together, e.g. Jacket + Sleeveless = a vest.
const COMBOS = [{ all: ['jacket', 'tank'], make: 'vest' }];
export const combine = (ids) => COMBOS.reduce((list, c) => (c.all.every((id) => list.includes(id))
  ? [c.make, ...list.filter((id) => !c.all.includes(id))] : list), ids);
export const byId = (id) => TEMPLATES.find((t) => t.id === id) || null;

const haystack = (p) => [...(p.category || []), ...(p.tags || []), p.name || ''].join(' ').toLowerCase();
const hasAny = (text, terms = []) => terms.some((t) => new RegExp(`\\b${t}s?\\b`, 'i').test(text));
export const autoTemplate = (p) => TEMPLATES.find((t) => hasAny(haystack(p), t.include) && !hasAny(haystack(p), t.exclude)) || null;

// Turn a type on or off. A product can have several types, but all tops or all bottoms.
export function toggleType(ids, id) {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  return [...ids.filter((x) => byId(x)?.slot === byId(id)?.slot), id];
}
