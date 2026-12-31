import { useState, useEffect, useCallback } from 'react';
import { fetchProducts, updateProduct, fetchShopOrder, shuffleShopOrder, unshuffleShopOrder } from '../lib/api';
import { useCurrency } from '../context/CurrencyContext';
import { cleanSizes } from '../lib/sizes';
import { positionOf, sortBySection, tagsWithPosition } from '../lib/sectionOrder';

const IMG_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace('/api', '');

function imgSrc(p) {
  if (!p?.image) return '/images/VIBE.png';
  return p.image.startsWith('/images') ? IMG_BASE + p.image : p.image;
}

// Mirrors the exact section → tag mapping (and fallback behavior) used in the
// storefront's Home.jsx, so what's shown here always matches what customers see.
const CAN_SHUFFLE = ['new-arrivals', 'curated-for-you', 'top-products'];

const HOME_SECTIONS = [
  {
    slug: 'new-arrivals',
    label: 'New Arrivals',
    limit: 8,
    fallback: (products) => sortBySection(products.filter(p => p.isNew), 'new-arrivals'),
    fallbackNote: 'Nothing tagged yet — the homepage is currently falling back to products marked "New" (isNew).',
  },
  {
    slug: 'curated-for-you',
    label: 'Curated For You',
    limit: 6, // outfit bundles (Fits tab) are shown first and share these slots
    fallback: () => [],
    fallbackNote: 'Nothing tagged yet — this section is hidden on the homepage until at least one product is tagged.',
  },
  {
    slug: 'sales',
    label: 'Sales (not on the homepage)',
    limit: Infinity,
    fallback: (products) => products.filter(p => p.isSale),
    fallbackNote: 'The homepage has no Sales section. The Sales link in the store menu lists products marked "On Sale".',
  },
  {
    slug: 'top-products',
    label: 'Top Products',
    fallback: (products) => sortBySection(
      products.some(p => p.category?.includes('new-arrivals')) ? products.filter(p => p.category?.includes('new-arrivals')) : products.filter(p => p.isNew),
      'new-arrivals').slice(8),
    fallbackNote: 'Nothing tagged yet: the homepage shows New Arrivals that did not fit in the first 8. Free slots are always filled this way.',
    limit: 8,
  },
];

// The server's PUT replaces the whole product, so send every field back, not just the changed ones.
function productForm(p, category, tags) {
  const fd = new FormData();
  const sizes = cleanSizes(p.sizes);
  const fields = {
    name: p.name,
    price: p.price,
    originalPrice: p.originalPrice ?? '',
    weight: p.weight ?? '',
    description: p.description || '',
    category: JSON.stringify(category),
    sizes: JSON.stringify(sizes),
    sizeRequired: p.sizeRequired ?? sizes.length > 0,
    colors: JSON.stringify(p.colors || []),
    tags: JSON.stringify(tags),
    isNew: !!p.isNew,
    isSale: !!p.isSale,
    inStock: p.inStock !== false,
    rating: p.rating ?? 5,
    reviews: p.reviews ?? 0,
    stockQty: p.stockQty ?? '',
    maxPerOrder: p.maxPerOrder ?? '',
    limitedEdition: !!p.limitedEdition,
    image: p.image || '',
    images: JSON.stringify(p.images || []),
  };
  Object.entries(fields).forEach(([key, value]) => fd.append(key, String(value)));
  return fd;
}

export default function SectionsPanel() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [saving, setSaving]     = useState(false);
  const [picks, setPicks]       = useState({}); // "add a product" choices, by section slug
  const [toast, setToast]       = useState(null);
  const { formatPrice } = useCurrency();
  const [shuffles, setShuffles] = useState({}); // which sections are shuffled on the store

  useEffect(() => {
    fetchShopOrder().then(res => { if (res.success) setShuffles(res.sections || {}); }).catch(() => {});
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    fetchProducts()
      .then(res => {
        if (res.success) { setProducts(res.products); setError(''); }
        else setError('Failed to load products.');
      })
      .catch(() => setError("Cannot connect to server. Make sure it's running on port 4000."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2500);
  };

  const changeShuffle = async (section, shuffle) => {
    setSaving(true);
    try {
      const res = await (shuffle ? shuffleShopOrder : unshuffleShopOrder)(section.slug);
      if (!res.success) throw new Error(res.message || 'Could not change the order');
      setShuffles(res.sections || {});
      showToast(shuffle ? `${section.label} shuffled` : `${section.label} is back to your order`);
    } catch (err) {
      showToast(err.message || 'Could not change the order', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Puts `productId` at `position` (1-based) in a section, or takes it out (position null),
  // then renumbers the section and saves only the products that changed.
  const placeInSection = async (productId, slug, position) => {
    setSaving(true);
    try {
      // Fresh copy first, so we never write back an old stock number.
      const latest = await fetchProducts();
      if (!latest.success) throw new Error('Could not load products');
      const target = latest.products.find(p => p._id === productId);
      if (!target) throw new Error('Product no longer exists');

      const order = sortBySection(latest.products.filter(p => p._id !== productId && p.category?.includes(slug)), slug);
      if (position) order.splice(position - 1, 0, target);

      const changes = order
        .map((p, i) => ({ p, position: i + 1 }))
        .filter(c => positionOf(c.p, slug) !== c.position || !c.p.category?.includes(slug));
      if (!position) changes.push({ p: target, position: null });

      for (const { p, position: at } of changes) {
        const others = (p.category || []).filter(c => c !== slug);
        const res = await updateProduct(p._id, productForm(p, at ? [...others, slug] : others, tagsWithPosition(p, slug, at)));
        if (!res.success) throw new Error(res.message || 'Could not update product');
      }
      // Arranging by hand replaces a shuffle, otherwise the new position would not show
      if (position && shuffles[slug]?.seed) {
        const res = await unshuffleShopOrder(slug);
        if (res.success) setShuffles(res.sections || {});
      }
      showToast(position ? 'Section updated' : 'Removed from section');
    } catch (err) {
      showToast(err.message || 'Could not update section', 'error');
    } finally {
      const res = await fetchProducts().catch(() => null);
      if (res?.success) setProducts(res.products);
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-white/30 text-sm">
        Loading sections...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm rounded-xl px-4 py-3">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-white/40 text-sm max-w-2xl">
        Every home-page section, and exactly which products are tagged into it. Tag or untag a
        product from the <span className="text-white/70 font-medium">Products</span> tab's
        Category/Sections picker — changes show up here immediately on refresh.
      </p>

      {toast && (
        <div className={`fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg ${
          toast.type === 'error' ? 'bg-red-500 text-white' : 'bg-white text-black'
        }`}>
          {toast.msg}
        </div>
      )}

      {HOME_SECTIONS.map(section => {
        const tagged = sortBySection(products.filter(p => p.category?.includes(section.slug)), section.slug);
        const others = products.filter(p => !p.category?.includes(section.slug));
        const pick = picks[section.slug] || {};
        const setPick = (patch) => setPicks(prev => ({ ...prev, [section.slug]: { ...prev[section.slug], ...patch } }));
        const isUsingFallback = tagged.length === 0;
        const shown = isUsingFallback ? section.fallback(products) : tagged;

        return (
          <div key={section.slug} className="bg-[#0f0f0f] border border-white/[0.06] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-white font-bold text-sm">{section.label}</h3>
                <p className="text-white/25 text-[11px] mt-0.5">Tag: <code className="text-white/40">{section.slug}</code></p>
              </div>
              {CAN_SHUFFLE.includes(section.slug) && (
                <div className="flex items-center gap-2 ml-auto">
                  {shuffles[section.slug]?.seed && (
                    <button type="button" disabled={saving} onClick={() => changeShuffle(section, false)}
                      className="px-3 py-1.5 rounded-lg text-[11px] text-white/50 hover:text-white disabled:opacity-40">
                      Use my order
                    </button>
                  )}
                  <button type="button" disabled={saving} onClick={() => changeShuffle(section, true)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-black disabled:opacity-40">
                    🔀 Shuffle
                  </button>
                </div>
              )}
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                isUsingFallback ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
              }`}>
                {tagged.length} product{tagged.length !== 1 ? 's' : ''} tagged
              </span>
            </div>

            {isUsingFallback && (
              <div className="px-5 py-2.5 bg-amber-500/[0.05] border-b border-amber-500/10">
                <p className="text-amber-400/80 text-[11.5px]">{section.fallbackNote}</p>
              </div>
            )}

            <div className="p-5">
              {shuffles[section.slug]?.seed && (
                <p className="text-emerald-400/80 text-[11.5px] mb-3">Shuffled on the store. The list below shows your own order.</p>
              )}
              <div className="flex flex-wrap gap-2 mb-4">
                <select value={pick.id || ''} onChange={e => setPick({ id: e.target.value })}
                  className="flex-1 min-w-0 bg-[#111] border border-white/10 rounded-lg px-3 py-2 text-xs text-white">
                  <option value="">Add a product…</option>
                  {others.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
                </select>
                <select value={pick.position || 1} onChange={e => setPick({ position: Number(e.target.value) })}
                  className="bg-[#111] border border-white/10 rounded-lg px-3 py-2 text-xs text-white">
                  {Array.from({ length: tagged.length + 1 }, (_, i) => <option key={i} value={i + 1}>Position {i + 1}</option>)}
                </select>
                <button disabled={!pick.id || saving}
                  onClick={async () => { await placeInSection(pick.id, section.slug, pick.position || 1); setPick({ id: '' }); }}
                  className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold disabled:opacity-40">
                  {saving ? 'Saving…' : 'Add'}
                </button>
              </div>
              {shown.length === 0 ? (
                <p className="text-white/25 text-sm text-center py-6">No products available to show.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {(isUsingFallback ? shown.slice(0, section.limit) : shown).map((p, index) => {
                    const offPage = index >= section.limit;
                    return (
                      <div key={p._id} className={offPage ? 'group opacity-40' : 'group'}>
                        <div className="relative aspect-[3/4] rounded-lg overflow-hidden bg-white/[0.03] border border-white/[0.06]">
                          <img src={imgSrc(p)} alt={p.name} className="w-full h-full object-cover" />
                          {/* Only real tagged products can be removed — fallback filler isn't
                              actually tagged into this section, so there's nothing to untag. */}
                          {!isUsingFallback && (
                            <button
                              onClick={() => placeInSection(p._id, section.slug, null)}
                              disabled={saving}
                              title="Remove from this section"
                              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 backdrop-blur text-white flex items-center justify-center lg:opacity-0 lg:group-hover:opacity-100 transition-opacity hover:bg-red-500 disabled:opacity-60"
                            >
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                          )}
                        </div>
                        <p className="text-white text-xs font-medium mt-1.5 line-clamp-1">{p.name}</p>
                        <p className="text-white/30 text-[11px]">{formatPrice(p.price)}</p>
                        {!isUsingFallback && (
                          <select value={index + 1} disabled={saving}
                            onChange={e => placeInSection(p._id, section.slug, Number(e.target.value))}
                            className="w-full mt-1 bg-[#111] border border-white/10 rounded-md px-1.5 py-1 text-[11px] text-white">
                            {tagged.map((_, i) => <option key={i} value={i + 1}>Position {i + 1}</option>)}
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {shown.length > section.limit && (
                <p className="text-white/25 text-[11px] mt-3">
                  The homepage only shows the first {section.limit}{isUsingFallback ? '' : '; faded products are not shown'}.
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}