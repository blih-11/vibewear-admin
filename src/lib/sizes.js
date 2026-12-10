// Single rule for product sizes (keep the server, store and admin copies the same).
export const PRESET_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '28', '30', '32', '34', '36'];

// "One Size", "1 size", "OS", "Free Size" etc. are not real sizes.
export const isOneSize = (s) => /^(os|osfa|((one|1|free)[\s-]*size([\s-]*fits[\s-]*(all|most))?))$/i.test(String(s).trim());

// Trims, drops one-size and duplicates, and orders presets first (S, M, L...), then custom sizes.
export function cleanSizes(list) {
  const seen = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    const text = String(raw).trim();
    if (!text || isOneSize(text)) continue;
    const value = PRESET_SIZES.find(p => p.toLowerCase() === text.toLowerCase()) || text;
    seen.set(value.toLowerCase(), value);
  }
  const rank = (s) => (PRESET_SIZES.includes(s) ? PRESET_SIZES.indexOf(s) : PRESET_SIZES.length);
  return [...seen.values()].sort((a, b) => rank(a) - rank(b));
}

// The sizes a shopper must choose from. Empty means no size is needed.
export const getSizes = (product) => (product?.sizeRequired === false ? [] : cleanSizes(product?.sizes));
